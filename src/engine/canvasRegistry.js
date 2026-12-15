let activeCanvas = null;

export function setCanvasInstance(canvas) {
  activeCanvas = canvas;
}

export function getCanvasInstance() {
  return activeCanvas;
}
