export async function exportCard({ year, demo, metrics, range }) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#19152b";
  ctx.fillRect(0, 0, 1080, 1080);

  const art = new Image();
  art.src = "assets/orbit.webp";
  await art.decode();
  ctx.drawImage(art, 356, 0, 724, 510);
  const fade = ctx.createLinearGradient(356, 0, 780, 0);
  fade.addColorStop(0, "#19152b");
  fade.addColorStop(1, "#19152b00");
  ctx.fillStyle = fade;
  ctx.fillRect(356, 0, 724, 510);
  const lowerFade = ctx.createLinearGradient(0, 330, 0, 510);
  lowerFade.addColorStop(0, "#19152b00");
  lowerFade.addColorStop(1, "#19152b");
  ctx.fillStyle = lowerFade;
  ctx.fillRect(0, 330, 1080, 205);

  function write(text, x, y, size, color, weight = 700) {
    ctx.font = weight + " " + size + "px system-ui, sans-serif";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  write("WEB WRAP  /  " + year, 62, 82, 27, "#dbff75");
  write("Your year", 56, 245, 112, "#f6f3ff", 800);
  write("on the web.", 56, 357, 112, "#dbff75", 800);
  write(demo ? "SAMPLE RECAP" : "VISITS FOUND  ·  " + range, 62, 430, 25, "#cec0e5");

  metrics.forEach(([value, label], index) => {
    const x = 60 + index % 2 * 490;
    const y = 514 + Math.floor(index / 2) * 209;
    ctx.beginPath();
    ctx.roundRect(x, y, 470, 183, 20);
    ctx.fillStyle = "#241d38";
    ctx.fill();
    ctx.strokeStyle = "#504366";
    ctx.stroke();
    write(value, x + 28, y + 98, 63, "#f6f3ff", 800);
    write(label, x + 28, y + 145, 23, "#cdbbff");
  });
  write("Made with Web Wrap", 62, 1010, 24, "#cec0e5", 500);

  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Image export failed.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = "web-wrap-" + year + (demo ? "-sample" : "") + ".png";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

