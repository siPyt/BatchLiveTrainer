// Builds the Course 7009 study guide PDF from studyguide7009/source/*.html.
// Run with: npm run guide:7009   (uses the Electron already in devDependencies)
// Chapters are the NN-*.html files in source/, concatenated in name order. Add a new
// NN-moduleX.html file to extend the guide; the PDF name follows the highest module number.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..', 'studyguide7009')
const srcDir = path.join(root, 'source')

function assemble() {
  const parts = fs.readdirSync(srcDir).filter(f => /^\d\d-.+\.html$/.test(f)).sort()
  const modules = parts.map(f => /^\d\d-module(\d+)\.html$/.exec(f)).filter(Boolean).map(m => Number(m[1]))
  const last = modules.length ? Math.max(...modules) : 0
  const css = fs.readFileSync(path.join(srcDir, 'guide.css'), 'utf8')
  const body = parts.map(f => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n')
    .replace(/<!--include:([\w.-]+)-->/g, (_, f) => fs.readFileSync(path.join(srcDir, f), 'utf8'))
    // Page breaks go on an empty marker, not on the heading: Chromium doubles the outline title of a heading that carries the break.
    .replace(/<h2 data-toc/g, '<div class="page-break"></div><h2 data-toc')
    .replaceAll('{{LAST_MODULE}}', String(last))
    .replaceAll('{{BUILD_DATE}}', new Date().toISOString().slice(0, 10))
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Course 7009 Study Guide</title><style>${css}</style></head><body>${body}</body></html>`
  return { html, last }
}

// Numbers h2/h3 headings and fills <nav id="toc"> with links to them.
const buildToc = `(() => {
  const toc = document.getElementById('toc')
  if (!toc) return 0
  const list = document.createElement('ol')
  let current = null, n = 0
  for (const h of document.querySelectorAll('h2[data-toc], h3[data-toc]')) {
    const id = h.id || ('s' + (++n))
    h.id = id
    const li = document.createElement('li')
    const a = document.createElement('a')
    a.href = '#' + id
    a.textContent = h.dataset.toc || h.textContent
    li.appendChild(a)
    if (h.tagName === 'H2') { li.className = 'toc-chapter'; list.appendChild(li); current = document.createElement('ol'); li.appendChild(current) }
    else (current ?? list).appendChild(li)
  }
  toc.appendChild(list)
  return n
})()`

app.disableHardwareAcceleration()

/** Chromium repeats the outline title of a heading that starts a page ("TitleTitle"). Blank out the repeat in place,
 * which keeps every byte offset (and so the xref table) valid. */
function fixOutlineTitles(pdf) {
  const repeated = (t, unit) => t.length % (2 * unit) === 0 && t.slice(0, t.length / 2) === t.slice(t.length / 2)
  const s = pdf.toString('latin1')
    .replace(/(\/Title \()(.*?)(\)\n)/g, (m, a, t, c) => repeated(t, 1) ? a + t.slice(0, t.length / 2) + ' '.repeat(t.length / 2) + c : m)
    .replace(/(\/Title <FEFF)([0-9A-Fa-f]*)(>)/g, (m, a, t, c) => repeated(t, 4) ? a + t.slice(0, t.length / 2) + '0020'.repeat(t.length / 8) + c : m)
  return Buffer.from(s, 'latin1')
}
app.whenReady().then(async () => {
  const { html, last } = assemble()
  const tmp = path.join(os.tmpdir(), `study-guide-7009-${process.pid}.html`)
  fs.writeFileSync(tmp, html, 'utf8')
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  try {
    await win.loadFile(tmp)
    await win.webContents.executeJavaScript(buildToc)
    const pdf = fixOutlineTitles(await win.webContents.printToPDF({
      pageSize: 'Letter',
      printBackground: true,
      generateTaggedPDF: true,
      generateDocumentOutline: true,
      margins: { top: 0.55, bottom: 0.65, left: 0.6, right: 0.6 },
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: '<div style="font-size:8px;width:100%;padding:0 0.6in;color:#666;display:flex;justify-content:space-between">' +
        `<span>Course 7009 Study Guide - Modules 1 to ${last}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`
    }))
    for (const f of fs.readdirSync(root)) if (/^Course 7009 Study Guide - Modules 1 to \d+\.pdf$/.test(f)) fs.rmSync(path.join(root, f))
    const out = path.join(root, `Course 7009 Study Guide - Modules 1 to ${last}.pdf`)
    fs.writeFileSync(out, pdf)
    console.log(`Wrote ${out} (${Math.round(pdf.length / 1024)} KB)`)
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    fs.rmSync(tmp, { force: true })
    app.quit()
  }
})
