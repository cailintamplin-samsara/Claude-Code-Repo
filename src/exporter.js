import * as THREE from 'three';

export function exportPNG(renderer, scene, camera) {
  // Store original state
  const originalClearColor = renderer.getClearColor(new THREE.Color());
  const originalClearAlpha = renderer.getClearAlpha();
  const originalToneMapping = renderer.toneMapping;
  const originalSize = renderer.getSize(new THREE.Vector2());
  const originalPixelRatio = renderer.getPixelRatio();

  // Configure for transparent export
  const exportWidth = 2048;
  const exportHeight = 2048;

  renderer.setSize(exportWidth, exportHeight);
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  // Render
  renderer.render(scene, camera);

  // Export
  renderer.domElement.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'product-shot.png';
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');

  // Restore original state
  renderer.setSize(originalSize.x, originalSize.y);
  renderer.setPixelRatio(originalPixelRatio);
  renderer.setClearColor(originalClearColor, originalClearAlpha);
  renderer.toneMapping = originalToneMapping;
}
