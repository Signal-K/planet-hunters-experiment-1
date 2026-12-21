/**
 * Workaround for a Chrome/Windows ANGLE D3D11 driver bug.
 *
 * On that browser, calling `WEBGL_provoking_vertex.provokingVertexWEBGL(...)`
 * makes every later `compileShader` on that WebGL2 context return
 * COMPILE_STATUS false with an empty info log, while `isContextLost()` stays
 * false. PixiJS 8.19 calls it whenever the extension exists, then
 * `checkMaxIfStatementsInShader` loops forever (it halves the candidate count
 * to 0 and keeps retrying a shader that never compiles), which blocks the main
 * thread and freezes the tab.
 *
 * Hiding the extension keeps PixiJS on the default path that browsers without
 * `WEBGL_provoking_vertex` already take.
 */
let installed = false

export function installProvokingVertexWorkaround(): void {
  if (installed || typeof WebGL2RenderingContext === 'undefined') return
  installed = true
  const proto = WebGL2RenderingContext.prototype
  const original = proto.getExtension
  proto.getExtension = function patchedGetExtension(this: WebGL2RenderingContext, name: string) {
    if (String(name).toLowerCase() === 'webgl_provoking_vertex') return null
    return original.call(this, name)
  } as typeof proto.getExtension
}
