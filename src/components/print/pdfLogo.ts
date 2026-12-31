// Embed a bounded, same-origin PNG in both downloadable registers.
export async function pdfLogo(url?: string | null): Promise<string> {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = url || '/logo.png'
  try {
    await image.decode()
  } catch {
    image.src = '/logo.png'
    await image.decode()
  }
  const canvas = document.createElement('canvas')
  canvas.width = 360
  canvas.height = 240
  const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight)
  const w = image.naturalWidth * scale
  const h = image.naturalHeight * scale
  canvas.getContext('2d')!.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
  return canvas.toDataURL()
}
