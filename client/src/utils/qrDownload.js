/**
 * Renders an SVG QR element onto a white-backed canvas (with an optional bottom label)
 * and triggers a PNG download.
 */
export function downloadQrSvgAsPng(svgElement, { filename = 'qr-code.png', label = '' } = {}) {
  if (!svgElement) return;

  const svgData = new XMLSerializer().serializeToString(svgElement);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const img = new Image();

  img.onload = () => {
    const padding = 20;
    const labelHeight = label ? 40 : 0;
    canvas.width = img.width + padding * 2;
    canvas.height = img.height + padding * 2 + labelHeight;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, padding, padding);

    if (label) {
      ctx.fillStyle = '#000000';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, canvas.width / 2, img.height + padding + labelHeight / 2);
    }

    const pngFile = canvas.toDataURL('image/png');
    const downloadLink = document.createElement('a');
    downloadLink.href = pngFile;
    downloadLink.download = filename;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
  };

  img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
}
