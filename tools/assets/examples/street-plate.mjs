// Example: a street name plate drawn on a canvas. node ../export_glb.mjs street-plate.mjs plate.glb
export default (THREE) => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 300;
  const g = c.getContext('2d');
  g.fillStyle = '#123f7c'; g.fillRect(0, 0, 512, 300);
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(20, 20, 472, 260);
  g.fillStyle = '#fff'; g.font = 'bold 64px serif'; g.textAlign = 'center';
  g.fillText('Rue de la', 256, 130); g.fillText('LOGE', 256, 215);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.33), new THREE.MeshStandardMaterial({ map }));
  plate.name = 'street-plate';
  return plate;
};
