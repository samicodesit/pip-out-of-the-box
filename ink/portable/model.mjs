import {scanRGB} from '../../src/vision.ts'

export function perceive(input) {
  if (input.error) return {...input,start:null,goal:null,surfaces:[],blocks:[]}
  return scanRGB(input)
}

// Scout uses exact equality of serialized states for memoization. Keep the
// serialized value itself as the key. Practice has no server audit hashes.
export const hash=serialized=>serialized

// advance() still validates every action. Scout supplies a complete answer
// to its infer callback and never consumes an image prompt or calls Ollama.
export const prompt=()=>null
export function local() { throw Error('Practice requires the bundled Scout model.') }
