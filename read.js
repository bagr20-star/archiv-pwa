export async function read(file, status) {
  const asset = (name) => new URL('reader/' + name, document.baseURI).href
  let worker, pdf
  async function recognize(image) {
    status.textContent = 'Rozpoznávám text na zařízení…'
    if (!worker) {
      await import('./reader/tesseract.min.js')
      worker = await window.Tesseract.createWorker('ces', 1, {
        workerPath: asset('worker.min.js'),
        corePath: asset('tesseract-core-lstm.wasm.js'),
        langPath: asset(''),
        workerBlobURL: false,
      })
    }
    return (await worker.recognize(image)).data.text
  }
  try {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return await recognize(file)
    const reader = await import('./reader/pdf.mjs')
    reader.GlobalWorkerOptions.workerSrc = asset('pdf.worker.mjs')
    pdf = await reader.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise
    if (pdf.numPages > 50) throw Error('Vyberte PDF s nejvýše 50 stranami.')
    const pages = []
    for (let n = 1; n <= pdf.numPages; n++) {
      status.textContent = `Čtu stranu ${n} z ${pdf.numPages}…`
      const page = await pdf.getPage(n)
      const content = await page.getTextContent()
      let text = content.items.map((i) => (i.str || '') + (i.hasEOL ? '\n' : ' ')).join('')
      if (text.trim().length < 25) {
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: 1900 / Math.max(base.width, base.height) })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
        text = await recognize(canvas)
        canvas.width = 0
      }
      pages.push(text)
      page.cleanup()
    }
    return pages.join('\n')
  } finally {
    await worker?.terminate()
    await pdf?.destroy()
  }
}
