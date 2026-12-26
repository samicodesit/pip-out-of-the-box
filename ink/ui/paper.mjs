// A small camera scan for marker drawings. Input and output pixels are RGBA,
// already oriented. Corners are source pixel centres in TL, TR, BR, BL order.
// No browser APIs or game geometry are needed.
const clamp = (x, max) => Math.min(max, Math.max(0, x))
const length = ([x, y], [u, v]) => Math.hypot(u - x, v - y)

function luminance(data, width, height) {
  const scale = Math.max(1, Math.max(width, height) / 400)
  const w = Math.round(width / scale), h = Math.round(height / scale)
  const gray = new Uint8Array(width * height)
  const grid = new Float32Array(w * h), counts = new Uint16Array(w * h)
  for (let y = 0, i = 0; y < height; y++) {
    const row = Math.floor(y * h / height) * w
    for (let x = 0; x < width; x++, i++) {
      const r = data[i*4], g = data[i*4+1], b = data[i*4+2], a = data[i*4+3] / 255
      gray[i] = Math.round(255 + a * (.299*r + .587*g + .114*b - 255))
      // Give neutral paper an advantage over light wood on the edge map.
      const k = row + Math.floor(x * w / width)
      grid[k] += gray[i] - .55 * a * (Math.max(r,g,b) - Math.min(r,g,b))
      counts[k]++
    }
  }
  for (let i = 0; i < grid.length; i++) grid[i] /= counts[i]
  return {gray, grid, w, h}
}

// Search inwards from one side. Vote for a line crossing many independent
// scanlines. A marker stroke has light paper on BOTH sides and gets no vote.
function edge(grid, w, h, horizontal, reverse) {
  const n = horizontal ? h : w, span = horizontal ? w : h
  const stride = (horizontal ? w : 1) * (reverse ? -1 : 1)
  const rays = []
  for (let v = 0; v < span; v += 2) {
    const base = (horizontal ? v : v*w) + (reverse ? Math.abs(stride)*(n-1) : 0)
    const at = u => grid[base + u*stride]
    const outside = (at(0) + at(1) + at(2)) / 3
    const peaks = []
    for (let u = 1; u < n * .42; u++) {
      const jump = at(u) - at(u-1)
      if (Math.abs(jump) < 7) continue
      const inside = (at(u+1) + at(u+4) + at(u+7)) / 3
      if (inside < 72 || Math.abs(at(u+1)-at(u+7)) > 28) continue
      // Paper in shadow can be slightly darker than a light table. Require
      // the tone change to persist before and after the edge in either case.
      const before = (at(Math.max(0,u-2))+at(Math.max(0,u-5))+at(Math.max(0,u-8)))/3
      const sign = Math.sign(jump)
      const step = Math.min(sign*(inside - before), sign*(at(u+1) - at(Math.max(0,u-2))))
      if (step < 9 || sign*(inside-outside) < 3) continue
      const score = Math.min(step / 36, 1) + .002 * Math.abs(jump)
      const last = peaks.at(-1)
      if (last && last.u + 3 >= u) {
        if (score > last.score) peaks[peaks.length - 1] = {u, score}
      } else peaks.push({u, score})
    }
    rays.push({v, peaks:peaks.sort((a,b) => b.score-a.score).slice(0,4)})
  }
  if (rays.filter(r => r.peaks.length).length < rays.length*.22) return null
  const votes = new Float32Array(n + 2*span + 8)
  let best = 0, m = 0, b = 0
  for (let k = -Math.ceil(span*.32); k <= Math.ceil(span*.32); k++) {
    const slope = 2*k / span
    votes.fill(0)
    for (const {v, peaks} of rays) for (const {u, score} of peaks) {
      const j = Math.round(u - slope*v) + span
      votes[j-1] += score*.8
      votes[j] += score
      votes[j+1] += score*.8
    }
    for (let i = 0; i < votes.length; i++) if (votes[i] > best) {
      best = votes[i]
      b = i - span
      m = slope
    }
  }
  // Least squares on inliers only, at most one vote per ray.
  let support = 0
  for (const tolerance of [4, 2.5]) {
    let count = 0, x = 0, y = 0, xx = 0, xy = 0, score = 0
    for (const {v, peaks} of rays) {
      let d = tolerance, hit
      for (const peak of peaks) {
        const error = Math.abs(peak.u - (m*v + b))
        if (error < d) { d = error; hit = peak }
      }
      if (!hit) continue
      count++
      score += Math.min(1, hit.score)
      x += v
      y += hit.u
      xx += v*v
      xy += v*hit.u
    }
    if (count < rays.length*.22 || score < rays.length*.11) return null
    m = (count*xy - x*y) / (count*xx - x*x)
    b = (y - m*x) / count
    support = count / rays.length
  }
  b += Math.max(1.5, n*.012) // inset to avoid the shadow along a curled edge
  const depth = (b + m*span/2)/n
  return {m: reverse ? -m : m, b: reverse ? n-1-b : b, support, depth}
}

function findPage({grid, w, h}, width, height, full) {
  if (Math.min(w,h) < 32) return full
  const sides = [edge(grid,w,h,false,false), edge(grid,w,h,false,true),
    edge(grid,w,h,true,false), edge(grid,w,h,true,true)]
  // Rescue one low-contrast edge only when the other three are well supported.
  if (sides.filter(s => s?.support >= .39).length < 3) {
    for (let i = 0; i < sides.length; i++) if (sides[i]?.support < .39) sides[i] = null
  }
  const found = sides.filter(Boolean)
  if (found.length === 0 || (found.length === 1 &&
      (found[0].support < .73 || found[0].depth > .15))) return full
  const [left, right, top, bottom] = sides.map((s, i) =>
    s || {m: 0, b: [0,w-1,0,h-1][i]})
  function meet(vertical, horizontal) {
    const x = (vertical.b + vertical.m*horizontal.b) / (1 - vertical.m*horizontal.m)
    const y = horizontal.m*x + horizontal.b
    return [clamp(x, w-1)*(width-1)/(w-1), clamp(y, h-1)*(height-1)/(h-1)]
  }
  const points = [meet(left,top),meet(right,top),meet(right,bottom),meet(left,bottom)]
  return valid(points, width, height, .22) ? points : full
}

function valid(points, width, height, minimum) {
  if (!Array.isArray(points) || points.length !== 4 || !points.every(p =>
    Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
    p[0] >= 0 && p[0] < width && p[1] >= 0 && p[1] < height)) return false
  return points.every(([x,y], i) => {
    const [u,v] = points[(i+1)%4], [s,t] = points[(i+2)%4]
    return (u-x)*(t-y) - (v-y)*(s-x) > width*height*minimum
  })
}

// Inverse project a rectangular sheet onto the four measured corners.
function rectify(gray, w, h, [a,b,c,d]) {
  const width = Math.max(2, Math.round((length(a,b)+length(c,d))/2)+1)
  const height = Math.max(2, Math.round((length(b,c)+length(d,a))/2)+1)
  const dx = b[0]-c[0], dy = b[1]-c[1], ex = d[0]-c[0], ey = d[1]-c[1]
  const sx = a[0]-b[0]+c[0]-d[0], sy = a[1]-b[1]+c[1]-d[1], det = dx*ey-dy*ex
  const g = (sx*ey-sy*ex)/det, k = (sy*dx-sx*dy)/det
  const dest = new Uint8Array(width*height)
  for (let y = 0, i = 0; y < height; y++) {
    const v = y/(height-1)
    for (let x = 0; x < width; x++, i++) {
      const u = x/(width-1), z = 1+g*u+k*v
      const l = 1-u-v, p = (1+g)*u, q = (1+k)*v
      const tx = clamp((l*a[0]+p*b[0]+q*d[0])/z, w-1)
      const ty = clamp((l*a[1]+p*b[1]+q*d[1])/z, h-1)
      const ix = Math.min(w-2, Math.floor(tx)), iy = Math.min(h-2, Math.floor(ty))
      const j = iy*w+ix, fx = tx-ix, fy = ty-iy
      dest[i] = Math.round((1-fy)*((1-fx)*gray[j]+fx*gray[j+1]) +
        fy*((1-fx)*gray[j+w]+fx*gray[j+w+1]))
    }
  }
  return {width, height, gray:dest}
}

function quantile(histogram, fraction) {
  let total = histogram.reduce((x,y) => x+y) * fraction
  return histogram.findIndex(n => (total -= n) <= 0)
}

function clean({width:w,height:h,gray}) {
  const stride = w+1, sum = new Uint32Array((h+1)*stride)
  const tones = new Uint32Array(256), noise = new Uint32Array(256)
  for (let y = 0, i = 0; y < h; y++) {
    let total = 0
    for (let x = 0; x < w; x++, i++) {
      total += gray[i]
      sum[i+y+stride+1] = total + sum[i+y+1]
      tones[gray[i]]++
      if (x) noise[Math.abs(gray[i]-gray[i-1])]++
    }
  }
  const background = quantile(tones,.8)
  const grain = quantile(noise,.8)
  const radius = Math.max(6, Math.round(Math.max(w,h)/65))
  const mask = new Uint8Array(gray.length)
  for (let y = 0, i = 0; y < h; y++) {
    const top = Math.max(0,y-radius), bottom = Math.min(h,y+radius+1)
    for (let x = 0; x < w; x++, i++) {
      const left = Math.max(0,x-radius), right = Math.min(w,x+radius+1)
      const area = (right-left)*(bottom-top)
      const local = (sum[bottom*stride+right]-sum[bottom*stride+left] -
        sum[top*stride+right]+sum[top*stride+left])/area
      const drop = local - gray[i]
      // Local contrast preserves faint strokes under uneven lighting. An
      // absolute black level keeps the interior of filled shapes solid.
      if (gray[i] < background*.36 || drop > Math.max(12, grain*3, local*.10)) mask[i] = 2
      else if (drop > Math.max(7, grain*1.6, local*.055)) mask[i] = 1
    }
  }

  // Grow strong strokes into weaker connected pixels and discard camera grain.
  const queue = new Uint32Array(gray.length)
  const data = new Uint8ClampedArray(gray.length*4).fill(255)
  let ink = 0, components = 0
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 2) continue
    let size = 1, x0 = w, x1 = 0, y0 = h, y1 = 0
    mask[i] = 0
    queue[0] = i
    for (let j = 0; j < size; j++) {
      const u = queue[j], x = u%w, y = Math.floor(u/w)
      x0 = Math.min(x0,x); x1 = Math.max(x1,x)
      y0 = Math.min(y0,y); y1 = Math.max(y1,y)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const v = u + dy*w + dx
        if (x+dx < 0 || x+dx >= w || !mask[v]) continue
        mask[v] = 0
        queue[size++] = v
      }
    }
    const span = Math.max(x1-x0+1,y1-y0+1)
    if (size < 6 || span < Math.max(3, w*.006)) continue
    if (span > w*.014) components++
    ink += size
    for (let j = 0; j < size; j++) {
      const u = queue[j]*4
      data[u] = data[u+1] = data[u+2] = 0
    }
  }
  const inkRatio = ink / gray.length
  let warning = null
  if (inkRatio < .0006 || !components) warning = 'Try a darker pen on light paper.'
  else if (components > 32 || inkRatio > .42) warning = 'Crop to one route across the page.'
  else if (background < 85 || grain > 10) warning = 'Try brighter, more even light.'
  const confidence = warning ? .25 : Math.max(.5, .98 - grain*.03 - components*.004)
  return {data, inkRatio, confidence, warning}
}

// Optional corners override automatic detection. Confidence is a scan quality
// heuristic, never a claim that the drawing is a playable or solvable course.
export function scanPaper({data, width, height}, {corners} = {}) {
  if (![width,height].every(n => Number.isInteger(n) && n >= 2 && n <= 1700) ||
      data?.length !== width*height*4) throw Error('Expected RGBA pixels up to 1700 px per side.')
  const full = [[0,0],[width-1,0],[width-1,height-1],[0,height-1]]
  const input = luminance(data, width, height)
  const points = corners ?? findPage(input,width,height,full)
  if (!valid(points,width,height,.001)) throw Error('Choose four corners around the drawing.')
  const crop = points.some((p,i) => length(p,full[i]) > .01)
  const page = crop ? rectify(input.gray,width,height,points) : {gray:input.gray,width,height}
  return {width:page.width, height:page.height, corners:points, crop, ...clean(page)}
}
