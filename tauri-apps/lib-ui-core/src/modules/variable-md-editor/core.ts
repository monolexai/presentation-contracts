// @ts-nocheck - JS extensions from variableMD-core

import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import CharacterCount from '@tiptap/extension-character-count'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'

import { VmdBox } from './extensions/vmd-box.js'
import { MintlifyBlock } from './extensions/mintlify-block.js'
import { HybridHeading } from './extensions/hybrid-heading.js'
import { HybridMarkdownInline } from './extensions/hybrid-bold.js'
import { foldToolbar } from './format-row-fold'

const TOOLBAR_HTML = `
<div id="vmd-toolbar" role="toolbar" aria-label="Formatting">
  <div class="toolbar-group" data-fold="3">
    <button id="btn-bold" aria-label="Bold" title="Bold (⌘B)"><b>B</b></button>
    <button id="btn-italic" aria-label="Italic" title="Italic (⌘I)"><i>I</i></button>
    <button id="btn-underline" aria-label="Underline" title="Underline (⌘U)"><u>U</u></button>
    <button id="btn-strike" aria-label="Strikethrough" title="Strikethrough"><s>S</s></button>
    <button id="btn-highlight" aria-label="Highlight" title="Highlight">H</button>
  </div>
  <div class="toolbar-divider"></div>
  <div class="toolbar-group" data-fold="4">
    <button id="btn-h1" aria-label="Heading 1" title="Heading 1">H1</button>
    <button id="btn-h2" aria-label="Heading 2" title="Heading 2">H2</button>
    <button id="btn-h3" aria-label="Heading 3" title="Heading 3">H3</button>
    <button id="btn-paragraph" aria-label="Paragraph" title="Paragraph">¶</button>
  </div>
  <div class="toolbar-divider"></div>
  <div class="toolbar-group" data-fold="7">
    <button id="btn-bullet" aria-label="Bullet list" title="Bullet List">•</button>
    <button id="btn-ordered" aria-label="Numbered list" title="Ordered List">1.</button>
    <button id="btn-task" aria-label="Task list" title="Task List">☑</button>
  </div>
  <div class="toolbar-divider"></div>
  <div class="toolbar-group" data-fold="6">
    <button id="btn-blockquote" aria-label="Quote" title="Blockquote">"</button>
    <button id="btn-code" aria-label="Inline code" title="Inline Code">&lt;/&gt;</button>
    <button id="btn-vmdbox" aria-label="Box" title="Box (⌘⇧B)">▦</button>
    <button id="btn-hr" aria-label="Rule" title="Horizontal Rule">―</button>
  </div>
  <div class="toolbar-divider"></div>
  <div class="toolbar-group" data-fold="2">
    <button id="btn-align-left" aria-label="Align left" title="Align Left">⫷</button>
    <button id="btn-align-center" aria-label="Align centre" title="Align Center">⫶</button>
    <button id="btn-align-right" aria-label="Align right" title="Align Right">⫸</button>
  </div>
  <div class="toolbar-divider"></div>
  <div class="toolbar-group" data-fold="5">
    <button id="btn-monogrid-check" aria-label="Check box alignment" title="Monogrid: Check box alignment"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v17a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1H3"/><path d="m16 16 5 5"/><path d="m16 21 5-5"/></svg></button>
    <button id="btn-monogrid-fix" aria-label="Fix box alignment" title="Monogrid: fix box alignment in the text; Save writes it"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v17a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1H3"/><path d="m16 19 2 2 4-4"/></svg></button>
    <span id="monogrid-status" class="vmd-toolbar__status" role="status"></span>
  </div>
  <button type="button" class="vmd-toolbar__more" aria-haspopup="menu" aria-expanded="false" aria-label="More formatting" title="More formatting" hidden>…</button>
  <div class="toolbar-spacer"></div>
  <div id="char-count" data-fold="1">0 characters</div>
</div>
`

export interface VariableMDEditor {
  editor: Editor
  container: HTMLElement
  destroy: () => void
  getContent: () => string
  setContent: (content: string) => void
}

export function createVariableMDEditor(
  container: HTMLElement,
  initialContent: string = '',
  filePath?: string
): VariableMDEditor {
  let currentMarkdown = initialContent

  container.innerHTML = ''
  container.className = 'vmd-editor-wrapper'

  const toolbarWrapper = document.createElement('div')
  toolbarWrapper.innerHTML = TOOLBAR_HTML
  const toolbar = toolbarWrapper.firstElementChild as HTMLElement
  container.appendChild(toolbar)

  const editorEl = document.createElement('div')
  editorEl.id = 'vmd-editor'
  editorEl.className = 'vmd-editor-content'
  container.appendChild(editorEl)

  const htmlContent = markdownToHtml(initialContent)

  const editor = new Editor({
    element: editorEl,
    extensions: [
      StarterKit.configure({
        heading: false,
        bold: false,
        italic: false,
        codeBlock: false,
        underline: false,
      }),
      HybridHeading.configure({
        levels: [1, 2, 3, 4, 5, 6],
      }),
      HybridMarkdownInline,
      CharacterCount,
      Underline.configure({
        HTMLAttributes: { class: 'editor-underline' },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { class: 'editor-link' },
      }).extend({ name: 'customLink' }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Highlight.configure({
        multicolor: false,
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      VmdBox,
      MintlifyBlock,
    ],
    content: htmlContent,
    autofocus: true,
    onUpdate: ({ editor }) => {
      updateCharCount(editor, container)
      updateActiveButtons(editor, container)
    },
    onSelectionUpdate: ({ editor }) => {
      updateActiveButtons(editor, container)
    },
  })

  bindToolbarEvents(editor, container)
  const unfold = foldToolbar(toolbar)

  updateCharCount(editor, container)

  return {
    editor,
    container,
    destroy: () => {
      unfold()
      editor.destroy()
    },
    getContent: () => htmlToMarkdown(editor.getHTML()),
    setContent: (content: string) => {
      currentMarkdown = content
      editor.commands.setContent(markdownToHtml(content))
    },
  }
}

const MINTLIFY_COMPONENTS = [
  'Warning', 'Info', 'Tip', 'Note', 'Check', 'Danger',
  'Accordion', 'AccordionGroup',
  'Tabs', 'Tab',
  'Card', 'CardGroup',
  'CodeGroup',
  'Frame', 'Steps', 'Step',
  'ParamField', 'ResponseField',
  'Panel', 'Banner', 'Badge', 'Update', 'Tooltip',
  'Expandable', 'View', 'Tiles', 'Tile', 'Mermaid', 'Color'
]

function detectMintlifyOpen(line: string): string | null {
  const trimmed = line.trim()
  for (const comp of MINTLIFY_COMPONENTS) {
    if (trimmed.startsWith(`<${comp}>`) || trimmed.startsWith(`<${comp} `)) {
      return comp
    }
  }
  return null
}

const BOX_PATTERNS = {
  boxDrawing: /[┌┐└┘├┤┬┴┼╔╗╚╝╠╣╦╩╬║]/,
  chart: /\d+%?\s*[┤├]\s*[▓▒░█]+/,
  boxTable: /^\s*[│].+[│]\s*$/,
  specialSymbols: /[◈◆◇○●□■▲▼►◄]/,
  codeFence: /^```/,
}

function isBoxLine(line: string): boolean {
  if (!line || line.trim() === '') return false
  if (BOX_PATTERNS.boxDrawing.test(line)) return true
  if (BOX_PATTERNS.chart.test(line)) return true
  if (BOX_PATTERNS.boxTable.test(line)) return true
  if (BOX_PATTERNS.specialSymbols.test(line)) return true
  if (line.trim().startsWith('```')) return true
  return false
}

function isTableSeparator(line: string): boolean {
  if (!line) return false
  const trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return false
  const content = trimmed.slice(1, -1).replace(/\|/g, '')
  return /^[\s\-:]+$/.test(content) && content.includes('-')
}

function isMdTableStart(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false
  const firstLine = lines[idx].trim()
  const secondLine = lines[idx + 1].trim()
  if (!firstLine.startsWith('|') || !firstLine.endsWith('|')) return false
  if (!isTableSeparator(secondLine)) return false
  return true
}

function collectTableLines(lines: string[], startIdx: number): string[] {
  const tableLines: string[] = []
  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i].trim()
    if (line.startsWith('|') && line.endsWith('|')) {
      tableLines.push(lines[i])
    } else {
      break
    }
  }
  return tableLines
}

function parseTableToHtml(tableText: string): string {
  const lines = tableText.trim().split('\n')
  if (lines.length < 2) return `<pre class="vmd-box">${escapeHtml(tableText)}</pre>`

  const headerLine = lines[0].trim()
  const headers = headerLine.slice(1, -1).split('|').map(s => s.trim())

  const separatorLine = lines[1].trim()
  const alignments = separatorLine.slice(1, -1).split('|').map(cell => {
    const trimmed = cell.trim()
    if (trimmed.startsWith(':') && trimmed.endsWith(':')) return 'center'
    if (trimmed.endsWith(':')) return 'right'
    if (trimmed.startsWith(':')) return 'left'
    return ''
  })

  let html = '<table class="vmd-table">'

  html += '<thead><tr>'
  headers.forEach((header, idx) => {
    const align = alignments[idx] || ''
    html += `<th${align ? ` style="text-align:${align}"` : ''}>${escapeHtml(header)}</th>`
  })
  html += '</tr></thead>'

  if (lines.length > 2) {
    html += '<tbody>'
    for (let i = 2; i < lines.length; i++) {
      const line = lines[i].trim()
      if (!line.startsWith('|')) continue

      const cells = line.slice(1, -1).split('|').map(s => s.trim())
      html += '<tr>'
      cells.forEach((cell, idx) => {
        const align = alignments[idx] || ''
        html += `<td${align ? ` style="text-align:${align}"` : ''}>${escapeHtml(cell)}</td>`
      })
      html += '</tr>'
    }
    html += '</tbody>'
  }

  html += '</table>'
  return html
}

function isBoxBlock(lines: string[], startIdx: number): boolean {
  if (!isBoxLine(lines[startIdx])) return false
  let boxCount = 0
  for (let j = startIdx; j < Math.min(startIdx + 3, lines.length); j++) {
    if (isBoxLine(lines[j])) boxCount++
  }
  return boxCount >= 2
}

interface ParsedAtxHeading {
  level: number
  text: string
}

function parseAtxHeading(line: string): ParsedAtxHeading | null {
  const normalizedLine = line.replace(/\r$/, '')
  const headingMatch = normalizedLine.match(/^\uFEFF?[ \t]{0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+[ \t]*)?$/)
  if (!headingMatch) return null

  return {
    level: headingMatch[1].length,
    text: headingMatch[2],
  }
}

export function markdownToHtml(markdown: string): string {
  if (!markdown) return '<p></p>'

  const lines = markdown.split('\n')
  const result: string[] = []
  let i = 0
  let inCodeBlock = false

  while (i < lines.length) {
    const line = lines[i]

    if (line.trim() === ':::box:' || line.trim() === '::box:') {
      const blockLines: string[] = []
      i++
      while (i < lines.length && lines[i].trim() !== ':::') {
        blockLines.push(lines[i])
        i++
      }
      if (i < lines.length) {
        i++
      }
      const content = blockLines.map(escapeHtml).join('\n')
      result.push(`<div class="vmd-box-wrapper" data-box-type="box"><pre class="vmd-box">${content}</pre></div>`)
      continue
    }

    if (isMdTableStart(lines, i)) {
      const tableLines = collectTableLines(lines, i)
      const rawTable = tableLines.join('\n')
      const tableHtml = parseTableToHtml(rawTable)
      const escapedRaw = escapeHtml(rawTable).replace(/"/g, '&quot;')
      result.push(`<div class="vmd-box-wrapper vmd-box-table-wrapper" data-box-type="table" data-raw="${escapedRaw}"><div class="vmd-table-container">${tableHtml}</div></div>`)
      i += tableLines.length
      continue
    }

    if (line.trim().startsWith('```')) {
      if (!inCodeBlock) {
        inCodeBlock = true
        const blockLines: string[] = [line]
        i++
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          blockLines.push(lines[i])
          i++
        }
        if (i < lines.length) {
          blockLines.push(lines[i])
          i++
        }
        const content = blockLines.map(escapeHtml).join('\n')
        result.push(`<div class="vmd-box-wrapper"><pre class="vmd-box">${content}</pre></div>`)
        inCodeBlock = false
        continue
      }
    }

    const mintlifyComp = detectMintlifyOpen(line)
    if (mintlifyComp) {
      const blockLines: string[] = [line]
      const closeTag = `</${mintlifyComp}>`
      i++
      while (i < lines.length) {
        blockLines.push(lines[i])
        if (lines[i].includes(closeTag)) {
          i++
          break
        }
        i++
      }
      const rawContent = blockLines.join('\n')
      const escapedContent = escapeHtml(rawContent)
      result.push(`<div class="mintlify-block-wrapper" data-component="${mintlifyComp}"><pre class="mintlify-source" style="display:none">${escapedContent}</pre></div>`)
      continue
    }

    if (isBoxBlock(lines, i)) {
      const blockLines: string[] = []
      let emptyCount = 0

      while (i < lines.length) {
        if (lines[i].trim() === '') {
          emptyCount++
          blockLines.push('')
          if (emptyCount >= 2) {
            while (blockLines.length > 0 && blockLines[blockLines.length - 1] === '') {
              blockLines.pop()
            }
            break
          }
        } else {
          emptyCount = 0
          if (!isBoxLine(lines[i])) {
            const prevLine = i > 0 ? lines[i - 1] : ''
            const nextLine = i + 1 < lines.length ? lines[i + 1] : ''
            if (!isBoxLine(prevLine) && !isBoxLine(nextLine)) {
              break
            }
          }
          blockLines.push(lines[i])
        }
        i++
      }

      const content = blockLines.map(escapeHtml).join('\n')
      result.push(`<div class="vmd-box-wrapper"><pre class="vmd-box">${content}</pre></div>`)
      continue
    }

    if (line.trim() === '') {
      result.push('<p></p>')
      i++
      continue
    }

    const heading = parseAtxHeading(line)
    if (heading) {
      const text = escapeHtml(heading.text)
      result.push(`<h${heading.level}>${text}</h${heading.level}>`)
      i++
      continue
    }

    result.push(`<p>${escapeHtml(line)}</p>`)
    i++
  }

  return result.join('') || '<p></p>'
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function unescapeHtml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
}

function htmlToMarkdown(html: string): string {
  if (!html) return ''

  const lines: string[] = []

  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')

  function processNode(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || ''
      if (text.trim()) {
        lines.push(text)
      }
      return
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return

    const el = node as Element
    const tagName = el.tagName.toLowerCase()

    switch (tagName) {
      case 'h1':
        lines.push('# ' + (el.textContent || ''))
        break
      case 'h2':
        lines.push('## ' + (el.textContent || ''))
        break
      case 'h3':
        lines.push('### ' + (el.textContent || ''))
        break
      case 'h4':
        lines.push('#### ' + (el.textContent || ''))
        break
      case 'h5':
        lines.push('##### ' + (el.textContent || ''))
        break
      case 'h6':
        lines.push('###### ' + (el.textContent || ''))
        break
      case 'p':
        const pText = el.textContent || ''
        lines.push(pText)
        break
      case 'pre':
        if (el.classList.contains('vmd-box')) {
          const preText = el.textContent || ''
          if (preText.trim().startsWith('```')) {
            lines.push(preText)
          } else {
            lines.push(':::box:')
            lines.push(preText)
            lines.push(':::')
          }
        } else {
          lines.push(el.textContent || '')
        }
        break
      case 'div':
        if (el.classList.contains('mintlify-block-wrapper')) {
          const pre = el.querySelector('pre.mintlify-source')
          if (pre) {
            lines.push(pre.textContent || '')
          }
        } else if (el.classList.contains('vmd-box-wrapper')) {
          const boxType = el.getAttribute('data-box-type')
          const rawData = el.getAttribute('data-raw')
          if (rawData) {
            lines.push(unescapeHtml(rawData))
          } else {
            const pre = el.querySelector('pre.vmd-box')
            if (pre) {
              const preText = pre.textContent || ''
              if (preText.trim().startsWith('```')) {
                lines.push(preText)
              } else if (boxType === 'code') {
                const lang = el.getAttribute('data-language') || ''
                lines.push('```' + lang)
                lines.push(preText)
                lines.push('```')
              } else {
                lines.push(':::box:')
                lines.push(preText)
                lines.push(':::')
              }
            } else {
              el.childNodes.forEach(child => processNode(child))
            }
          }
        } else {
          el.childNodes.forEach(child => processNode(child))
        }
        break
      case 'table':
        const tableLines = tableToMarkdown(el)
        lines.push(tableLines)
        break
      case 'ul':
        el.querySelectorAll(':scope > li').forEach(li => {
          lines.push('- ' + (li.textContent || ''))
        })
        break
      case 'ol':
        let num = 1
        el.querySelectorAll(':scope > li').forEach(li => {
          lines.push(`${num}. ` + (li.textContent || ''))
          num++
        })
        break
      case 'blockquote':
        const bqText = el.textContent || ''
        bqText.split('\n').forEach(line => {
          lines.push('> ' + line)
        })
        break
      case 'hr':
        lines.push('---')
        break
      default:
        el.childNodes.forEach(child => processNode(child))
    }
  }

  function tableToMarkdown(table: Element): string {
    const rows: string[] = []
    const thead = table.querySelector('thead')
    const tbody = table.querySelector('tbody')

    if (thead) {
      const headerCells = thead.querySelectorAll('th')
      const headers = Array.from(headerCells).map(th => th.textContent || '')
      rows.push('| ' + headers.join(' | ') + ' |')
      rows.push('| ' + headers.map(() => '---').join(' | ') + ' |')
    }

    if (tbody) {
      tbody.querySelectorAll('tr').forEach(tr => {
        const cells = tr.querySelectorAll('td')
        const cellTexts = Array.from(cells).map(td => td.textContent || '')
        rows.push('| ' + cellTexts.join(' | ') + ' |')
      })
    }

    return rows.join('\n')
  }

  doc.body.childNodes.forEach(child => processNode(child))

  return lines.join('\n')
}

function updateCharCount(editor: Editor, container: HTMLElement): void {
  const charCountEl = container.querySelector('#char-count')
  if (charCountEl) {
    const chars = editor.storage.characterCount?.characters?.() || 0
    charCountEl.textContent = `${chars} characters`
  }
}

function updateActiveButtons(editor: Editor, container: HTMLElement): void {
  const toggleClass = (id: string, condition: boolean) => {
    const el = container.querySelector(`#${id}`)
    if (el) {
      el.classList.toggle('active', condition)
      el.setAttribute('aria-pressed', String(condition))
    }
  }

  toggleClass('btn-bold', editor.isActive('bold'))
  toggleClass('btn-italic', editor.isActive('italic'))
  toggleClass('btn-underline', editor.isActive('underline'))
  toggleClass('btn-strike', editor.isActive('strike'))
  toggleClass('btn-highlight', editor.isActive('highlight'))
  toggleClass('btn-code', editor.isActive('code'))

  toggleClass('btn-h1', editor.isActive('heading', { level: 1 }))
  toggleClass('btn-h2', editor.isActive('heading', { level: 2 }))
  toggleClass('btn-h3', editor.isActive('heading', { level: 3 }))
  toggleClass('btn-paragraph', editor.isActive('paragraph') && !editor.isActive('heading'))

  toggleClass('btn-bullet', editor.isActive('bulletList'))
  toggleClass('btn-ordered', editor.isActive('orderedList'))
  toggleClass('btn-task', editor.isActive('taskList'))

  toggleClass('btn-blockquote', editor.isActive('blockquote'))
  toggleClass('btn-vmdbox', editor.isActive('vmdBox'))

  toggleClass('btn-align-left', editor.isActive({ textAlign: 'left' }))
  toggleClass('btn-align-center', editor.isActive({ textAlign: 'center' }))
  toggleClass('btn-align-right', editor.isActive({ textAlign: 'right' }))
}

function bindToolbarEvents(editor: Editor, container: HTMLElement): void {
  const bind = (id: string, handler: () => void) => {
    const el = container.querySelector(`#${id}`)
    if (el) el.addEventListener('click', handler)
  }

  bind('btn-bold', () => editor.chain().focus().toggleBold().run())
  bind('btn-italic', () => editor.chain().focus().toggleItalic().run())
  bind('btn-underline', () => editor.chain().focus().toggleUnderline().run())
  bind('btn-strike', () => editor.chain().focus().toggleStrike().run())
  bind('btn-highlight', () => editor.chain().focus().toggleHighlight().run())
  bind('btn-code', () => editor.chain().focus().toggleCode().run())

  bind('btn-h1', () => editor.chain().focus().toggleHeading({ level: 1 }).run())
  bind('btn-h2', () => editor.chain().focus().toggleHeading({ level: 2 }).run())
  bind('btn-h3', () => editor.chain().focus().toggleHeading({ level: 3 }).run())
  bind('btn-paragraph', () => editor.chain().focus().setParagraph().run())

  bind('btn-bullet', () => editor.chain().focus().toggleBulletList().run())
  bind('btn-ordered', () => editor.chain().focus().toggleOrderedList().run())
  bind('btn-task', () => editor.chain().focus().toggleTaskList().run())

  bind('btn-blockquote', () => editor.chain().focus().toggleBlockquote().run())
  bind('btn-vmdbox', () => editor.chain().focus().toggleVmdBox().run())
  bind('btn-hr', () => editor.chain().focus().setHorizontalRule().run())

  bind('btn-align-left', () => editor.chain().focus().setTextAlign('left').run())
  bind('btn-align-center', () => editor.chain().focus().setTextAlign('center').run())
  bind('btn-align-right', () => editor.chain().focus().setTextAlign('right').run())

  const tauriInvoke = (window as any).__TAURI__?.core?.invoke
  const gridStatus = container.querySelector('#monogrid-status') as HTMLElement | null
  const say = (words: string, state: 'ok' | 'issues'): void => {
    if (!gridStatus) return
    gridStatus.textContent = words
    gridStatus.dataset.state = state
  }

  if (tauriInvoke) {
    bind('btn-monogrid-check', async () => {
      const result = await tauriInvoke('monogrid_check', { text: htmlToMarkdown(editor.getHTML()) })
      say(result.ok ? '✓' : result.issue_count + ' issues', result.ok ? 'ok' : 'issues')
    })

    bind('btn-monogrid-fix', async () => {
      const result = await tauriInvoke('monogrid_fix', { text: htmlToMarkdown(editor.getHTML()) })
      editor.commands.setContent(markdownToHtml(result.content), { emitUpdate: true })
      say(result.fixed_count + ' fixed', result.remaining_issues === 0 ? 'ok' : 'issues')
    })
  } else {
    container.querySelector('#btn-monogrid-check')?.closest('.toolbar-group')?.remove()
  }
}

export default createVariableMDEditor
