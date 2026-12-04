// WebGL capability checks used by the map wrapper to choose MapLibre v6 (WebGL2), the v5 fallback (WebGL1), or the unavailable state.
function releaseContext(context: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (context === null) {
    return false;
  }
  context.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
}

export function supportsWebGL2(): boolean {
  try {
    return releaseContext(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

export function supportsWebGL1(): boolean {
  try {
    return releaseContext(document.createElement('canvas').getContext('webgl'));
  } catch {
    return false;
  }
}
