import { Node, mergeAttributes, InputRule } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import hljs from 'highlight.js'
import { parseMdxToHtmlSync, containsMdxComponents, renderMermaidDiagrams } from '../../mdx/mdx-parser'
import { openDialog } from '../../core/house-dialog'
import { openMintlifyForm } from './mintlify-form'
import './vmd-box.css'

const BOX_PATTERNS = {
  boxDrawing: /[┌┐└┘├┤┬┴┼╔╗╚╝╠╣╦╩╬║─│━┃╭╮╯╰]/,

  chart: /\d+%?\s*[┤├]\s*[▓▒░█]+/,

  boxTable: /^\s*[│║].+[│║]\s*$/,

  specialSymbols: /[◈◆◇○●□■▲▼►◄▪▫◊★☆✓✗✔✘]/,

  blockChars: /[█▓▒░▀▄▌▐]/,

  codeFence: /^```/,

  mdTable: /^\s*\|.+\|/,
}

function isBoxLine(line) {
  if (!line || line.trim() === '') return false
  return Object.values(BOX_PATTERNS).some(pattern => pattern.test(line))
}

function isCodeBlock(text) {
  if (!text) return false
  const trimmed = text.trim()
  return trimmed.startsWith('```') && trimmed.endsWith('```')
}

function isTableSeparator(line) {
  if (!line) return false
  const trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return false
  const content = trimmed.slice(1, -1).replace(/\|/g, '')
  return /^[\s\-:]+$/.test(content) && content.includes('-')
}

function isMdTable(text) {
  if (!text) return false
  const lines = text.trim().split('\n')
  if (lines.length < 2) return false

  const firstLine = lines[0].trim()
  const secondLine = lines[1].trim()

  if (!firstLine.startsWith('|') || !firstLine.endsWith('|')) return false
  if (!isTableSeparator(secondLine)) return false

  return true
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

function detectMintlifyComponent(text) {
  if (!text) return null
  const trimmed = text.trim()

  for (const comp of MINTLIFY_COMPONENTS) {
    if (trimmed.startsWith(`<${comp}`) || trimmed.startsWith(`<${comp.toLowerCase()}`)) {
      return comp
    }
  }
  return null
}

function detectBoxType(text) {
  if (!text) return 'ascii'
  if (isMdTable(text)) return 'table'
  if (isCodeBlock(text)) return 'code'
  if (detectMintlifyComponent(text)) return 'mintlify'
  return 'ascii'
}

function parseTableToHTML(text) {
  const lines = text.trim().split('\n')
  if (lines.length < 2) return `<pre>${escapeHTML(text)}</pre>`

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
    html += `<th${align ? ` style="text-align:${align}"` : ''}>${escapeHTML(header)}</th>`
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
        html += `<td${align ? ` style="text-align:${align}"` : ''}>${escapeHTML(cell)}</td>`
      })
      html += '</tr>'
    }
    html += '</tbody>'
  }

  html += '</table>'
  return html
}

function escapeHTML(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function parseCodeBlock(text) {
  if (!text) return { language: '', code: '' }
  const lines = text.split('\n')

  const firstLine = lines[0].trim()
  const langMatch = firstLine.match(/^```(\w*)/)
  const language = langMatch ? langMatch[1] : ''

  let codeLines = lines.slice(1)
  if (codeLines.length > 0 && codeLines[codeLines.length - 1].trim() === '```') {
    codeLines = codeLines.slice(0, -1)
  }

  return {
    language: language || 'plaintext',
    code: codeLines.join('\n')
  }
}

function parseMintlifyComponent(text) {
  const trimmed = text.trim()

  const openTagMatch = trimmed.match(/^<(\w+)([^>]*)>/)
  if (!openTagMatch) {
    return { name: '', props: {}, content: trimmed }
  }

  const name = openTagMatch[1]
  const propsStr = openTagMatch[2]

  const props = {}
  const propMatches = propsStr.matchAll(/(\w+)=(?:"([^"]*)"|{([^}]*)})/g)
  for (const m of propMatches) {
    props[m[1]] = m[2] || m[3] || ''
  }

  const closeTag = `</${name}>`
  const openTagEnd = openTagMatch[0].length
  const closeTagStart = trimmed.lastIndexOf(closeTag)

  let content = ''
  if (closeTagStart > openTagEnd) {
    content = trimmed.slice(openTagEnd, closeTagStart).trim()
  }

  return { name, props, content }
}

const COMPONENT_STYLES = {
  Warning: { class: 'mintlify-warning', icon: '⚠️', color: '#f59e0b' },
  Info: { class: 'mintlify-info', icon: 'ℹ️', color: '#3b82f6' },
  Tip: { class: 'mintlify-tip', icon: '💡', color: '#10b981' },
  Note: { class: 'mintlify-note', icon: '📝', color: '#6366f1' },
  Check: { class: 'mintlify-check', icon: '✅', color: '#22c55e' },
  Danger: { class: 'mintlify-danger', icon: '🚨', color: '#ef4444' },
  Accordion: { class: 'mintlify-accordion', icon: '▶', color: '#8b5cf6' },
  AccordionGroup: { class: 'mintlify-accordion-group', icon: '📂', color: '#8b5cf6' },
  Tabs: { class: 'mintlify-tabs', icon: '📑', color: '#06b6d4' },
  Tab: { class: 'mintlify-tab', icon: '📄', color: '#06b6d4' },
  Card: { class: 'mintlify-card', icon: '🃏', color: '#f97316' },
  CardGroup: { class: 'mintlify-card-group', icon: '🎴', color: '#f97316' },
  CodeGroup: { class: 'mintlify-code-group', icon: '📦', color: '#64748b' },
  Frame: { class: 'mintlify-frame', icon: '🖼️', color: '#ec4899' },
  Steps: { class: 'mintlify-steps', icon: '1️⃣', color: '#14b8a6' },
  Step: { class: 'mintlify-step', icon: '•', color: '#14b8a6' },
}

const CONTAINER_COMPONENTS = ['CardGroup', 'AccordionGroup', 'Tabs', 'Steps', 'CodeGroup']

function parseNestedMintlify(content) {
  if (!content || !content.trim()) return ''

  let result = ''
  let i = 0

  while (i < content.length) {
    let foundComp = null
    for (const comp of MINTLIFY_COMPONENTS) {
      if (content.substring(i).startsWith(`<${comp}>`) || content.substring(i).startsWith(`<${comp} `)) {
        foundComp = comp
        break
      }
    }

    if (foundComp) {
      const closeTag = `</${foundComp}>`

      const openTagEnd = content.indexOf('>', i) + 1
      if (openTagEnd === 0) {
        result += escapeHTML(content[i])
        i++
        continue
      }

      const openTag = content.substring(i, openTagEnd)
      if (openTag.endsWith('/>')) {
        result += renderSingleComponent(foundComp, '', openTag)
        i = openTagEnd
        continue
      }

      let depth = 1
      let j = openTagEnd
      while (j < content.length && depth > 0) {
        if (content.substring(j).startsWith(`<${foundComp}>`) || content.substring(j).startsWith(`<${foundComp} `)) {
          depth++
          j++
        } else if (content.substring(j).startsWith(closeTag)) {
          depth--
          if (depth === 0) break
          j++
        } else {
          j++
        }
      }

      const innerContent = content.substring(openTagEnd, j)
      const fullRaw = content.substring(i, j + closeTag.length)
      result += renderSingleComponent(foundComp, innerContent, fullRaw)
      i = j + closeTag.length
    } else {
      const nextOpen = content.indexOf('<', i + 1)
      if (nextOpen === -1) {
        result += escapeHTML(content.substring(i))
        break
      } else {
        result += escapeHTML(content.substring(i, nextOpen))
        i = nextOpen
      }
    }
  }

  return result
}

function renderSingleComponent(name, content, rawText) {
  const style = COMPONENT_STYLES[name] || { class: 'mintlify-unknown', icon: '📦', color: '#64748b' }

  const props = {}
  const propMatches = rawText.matchAll(/(\w+)=(?:"([^"]*)"|{([^}]*)})/g)
  for (const m of propMatches) {
    props[m[1]] = m[2] || m[3] || ''
  }

  const title = props.title || props.name || name
  const isContainer = CONTAINER_COMPONENTS.includes(name)

  const renderedContent = isContainer
    ? parseNestedMintlify(content)
    : (content.trim() ? escapeHTML(content.trim()) : '<em>Empty content</em>')

  const contentClass = name === 'CardGroup' ? 'mintlify-content mintlify-grid' : 'mintlify-content'

  return `
    <div class="mintlify-component ${style.class}" style="--mintlify-accent: ${style.color}">
      <div class="mintlify-header">
        <span class="mintlify-icon">${style.icon}</span>
        <span class="mintlify-name">${escapeHTML(title)}</span>
        <span class="mintlify-type">&lt;${name}&gt;</span>
      </div>
      <div class="${contentClass}">${renderedContent}</div>
    </div>
  `
}

function renderMintlifyPreview(text) {
  try {
    return parseMdxToHtmlSync(text)
  } catch (e) {
    console.error('[VmdBox] MDX parse error, falling back to basic rendering:', e)
    return renderMintlifyPreviewFallback(text)
  }
}

function renderMintlifyPreviewFallback(text) {
  const parsed = parseMintlifyComponent(text)
  const { name, props, content } = parsed

  const style = COMPONENT_STYLES[name] || { class: 'mintlify-unknown', icon: '📦', color: '#64748b' }
  const title = props.title || props.name || name
  const isContainer = CONTAINER_COMPONENTS.includes(name)

  const renderedContent = isContainer
    ? parseNestedMintlify(content)
    : (content ? escapeHTML(content) : '<em>Empty content</em>')

  const contentClass = name === 'CardGroup' ? 'mintlify-content mintlify-grid' : 'mintlify-content'

  return `
    <div class="mintlify-component ${style.class}" style="--mintlify-accent: ${style.color}">
      <div class="mintlify-header">
        <span class="mintlify-icon">${style.icon}</span>
        <span class="mintlify-name">${escapeHTML(title)}</span>
        <span class="mintlify-type">&lt;${name}&gt;</span>
      </div>
      <div class="${contentClass}">${renderedContent}</div>
    </div>
  `
}

function highlightCode(code, language) {
  try {
    const lang = language && hljs.getLanguage(language) ? language : 'plaintext'
    return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
  } catch (e) {
    return escapeHTML(code)
  }
}

function shouldBeVmdBox(text) {
  if (!text) return false

  if (isMdTable(text)) return true

  if (isCodeBlock(text)) return true

  const lines = text.split('\n')
  let boxLineCount = 0

  for (const line of lines.slice(0, 10)) {
    if (isBoxLine(line)) boxLineCount++
  }

  return boxLineCount >= 2
}

export const VmdBox = Node.create({
  name: 'vmdBox',

  group: 'block',

  atom: true,

  marks: '',

  code: true,

  defining: true,

  isolating: true,

  selectable: true,

  draggable: true,

  addAttributes() {
    return {
      textContent: {
        default: '',
        parseHTML: element => {
          const pre = element.tagName === 'PRE' ? element : element.querySelector('pre')
          if (pre) return pre.textContent || ''
          const raw = element.getAttribute('data-raw')
          if (raw) return raw
          return element.textContent || ''
        },
        renderHTML: () => ({}),
      },
      boxType: {
        default: 'ascii',
        parseHTML: element => element.getAttribute('data-box-type') || 'ascii',
        renderHTML: attributes => {
          if (!attributes.boxType || attributes.boxType === 'ascii') {
            return {}
          }
          return { 'data-box-type': attributes.boxType }
        },
      },
      language: {
        default: 'ascii',
        parseHTML: element => element.getAttribute('data-language') || 'ascii',
        renderHTML: attributes => {
          if (!attributes.language || attributes.language === 'ascii') {
            return {}
          }
          return { 'data-language': attributes.language }
        },
      },
      componentName: {
        default: '',
        parseHTML: element => element.getAttribute('data-component') || '',
        renderHTML: attributes => {
          if (!attributes.componentName) {
            return {}
          }
          return { 'data-component': attributes.componentName }
        },
      },
      componentProps: {
        default: '{}',
        parseHTML: element => element.getAttribute('data-props') || '{}',
        renderHTML: attributes => {
          if (!attributes.componentProps || attributes.componentProps === '{}') {
            return {}
          }
          return { 'data-props': attributes.componentProps }
        },
      },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'pre.vmd-box',
        getAttrs: element => ({
          textContent: element.textContent || '',
          boxType: 'ascii',
        }),
      },
      {
        tag: 'div.vmd-box-wrapper',
        getAttrs: element => {
          const pre = element.querySelector('pre')
          const table = element.querySelector('table.vmd-table')
          const boxType = element.getAttribute('data-box-type') || (table ? 'table' : 'ascii')
          const raw = element.getAttribute('data-raw')

          return {
            textContent: raw || (pre ? pre.textContent || '' : element.textContent || ''),
            boxType,
          }
        },
      },
      {
        tag: 'table.vmd-table',
        getAttrs: element => ({
          textContent: element.getAttribute('data-raw') || '',
          boxType: 'table',
        }),
      },
    ]
  },

  renderHTML({ node, HTMLAttributes }) {
    const text = node.attrs.textContent || ''
    const boxType = detectBoxType(text)

    if (boxType === 'table') {
      return [
        'div',
        mergeAttributes({
          class: 'vmd-box-wrapper vmd-box-table-wrapper',
          'data-box-type': 'table',
          'data-raw': text,
        }, HTMLAttributes),
        ['div', { class: 'vmd-table-container' }],
      ]
    }

    return [
      'div',
      mergeAttributes({
        class: 'vmd-box-wrapper',
        'data-box-type': boxType,
      }, HTMLAttributes),
      [
        'pre',
        { class: 'vmd-box' },
        text,
      ],
    ]
  },

  addCommands() {
    return {
      setVmdBox: () => ({ commands, chain }) => {
        return chain()
          .insertContent({
            type: this.name,
            attrs: { textContent: '// Enter your ASCII art here' },
          })
          .run()
      },

      toggleVmdBox: () => ({ commands, editor, state }) => {
        if (editor.isActive(this.name)) {
          return commands.deleteSelection()
        }
        const { from, to } = state.selection
        const text = state.doc.textBetween(from, to, '\n') || '// ASCII art'
        return commands.insertContentAt({ from, to }, {
          type: this.name,
          attrs: { textContent: text },
        })
      },

      wrapInVmdBox: () => ({ commands, state }) => {
        const { from, to } = state.selection
        const text = state.doc.textBetween(from, to, '\n')

        return commands.insertContentAt({ from, to }, {
          type: this.name,
          attrs: { textContent: text },
        })
      },
    }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-B': () => this.editor.commands.toggleVmdBox(),
    }
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^```(\w*)\s$/,
        handler: ({ state, range, chain, match }) => {
          const language = match[1] || ''
          chain()
            .deleteRange(range)
            .insertContent({
              type: 'vmdBox',
              attrs: {
                textContent: language ? `// ${language} code` : '// code',
                language: language || 'code',
              },
            })
            .run()
        },
      }),

      new InputRule({
        find: /^:::box:\s$/,
        handler: ({ state, range, chain }) => {
          chain()
            .deleteRange(range)
            .setVmdBox()
            .run()
        },
      }),

      new InputRule({
        find: /^::box:\s$/,
        handler: ({ state, range, chain }) => {
          chain()
            .deleteRange(range)
            .setVmdBox()
            .run()
        },
      }),

      ...['Warning', 'Info', 'Tip', 'Note', 'Check', 'Danger'].map(comp =>
        new InputRule({
          find: new RegExp(`^::${comp.toLowerCase()}:\\s$`),
          handler: ({ state, range, chain }) => {
            chain()
              .deleteRange(range)
              .insertContent({
                type: 'vmdBox',
                attrs: {
                  textContent: `<${comp}>\nYour content here\n</${comp}>`,
                  boxType: 'mintlify',
                  componentName: comp,
                },
              })
              .run()
          },
        })
      ),

      new InputRule({
        find: /^::accordion:\s$/,
        handler: ({ state, range, chain }) => {
          chain()
            .deleteRange(range)
            .insertContent({
              type: 'vmdBox',
              attrs: {
                textContent: `<Accordion title="Click to expand">\nHidden content here\n</Accordion>`,
                boxType: 'mintlify',
                componentName: 'Accordion',
              },
            })
            .run()
        },
      }),

      new InputRule({
        find: /^::tabs:\s$/,
        handler: ({ state, range, chain }) => {
          chain()
            .deleteRange(range)
            .insertContent({
              type: 'vmdBox',
              attrs: {
                textContent: `<Tabs>\n  <Tab title="Tab 1">\n    Content 1\n  </Tab>\n  <Tab title="Tab 2">\n    Content 2\n  </Tab>\n</Tabs>`,
                boxType: 'mintlify',
                componentName: 'Tabs',
              },
            })
            .run()
        },
      }),

      new InputRule({
        find: /^::card:\s$/,
        handler: ({ state, range, chain }) => {
          chain()
            .deleteRange(range)
            .insertContent({
              type: 'vmdBox',
              attrs: {
                textContent: `<Card title="Card Title" href="/path">\nCard description\n</Card>`,
                boxType: 'mintlify',
                componentName: 'Card',
              },
            })
            .run()
        },
      }),
    ]
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      let currentNode = node
      let currentBoxType = detectBoxType(currentNode.attrs.textContent || '')

      const wrapper = document.createElement('div')
      wrapper.className = 'vmd-box-wrapper vmd-box-editor ui-action-scope'
      wrapper.dataset.editor = 'true'
      wrapper.dataset.boxType = currentBoxType
      wrapper.style.cssText = `
        position: relative;
        overflow: hidden;
        box-sizing: border-box;
      `

      let contentEl = null

      const renderContent = () => {
        const text = currentNode.attrs.textContent || ''
        currentBoxType = detectBoxType(text)
        wrapper.dataset.boxType = currentBoxType

        if (contentEl) {
          contentEl.remove()
          contentEl = null
        }

        if (currentBoxType === 'mintlify') {
          wrapper.classList.add('vmd-box-mintlify-wrapper')
          wrapper.classList.remove('vmd-box-ascii-wrapper', 'vmd-box-code-wrapper', 'vmd-box-table-wrapper')

          const mintlifyContainer = document.createElement('div')
          mintlifyContainer.className = 'vmd-mintlify-container'
          mintlifyContainer.innerHTML = renderMintlifyPreview(text)
          renderMermaidDiagrams(mintlifyContainer)
          contentEl = mintlifyContainer
        } else if (currentBoxType === 'table') {
          wrapper.classList.add('vmd-box-table-wrapper')
          wrapper.classList.remove('vmd-box-ascii-wrapper', 'vmd-box-code-wrapper', 'vmd-box-mintlify-wrapper')

          const tableContainer = document.createElement('div')
          tableContainer.className = 'vmd-table-container'
          tableContainer.innerHTML = parseTableToHTML(text)
          contentEl = tableContainer
        } else if (currentBoxType === 'code') {
          wrapper.classList.add('vmd-box-code-wrapper')
          wrapper.classList.remove('vmd-box-table-wrapper', 'vmd-box-ascii-wrapper', 'vmd-box-mintlify-wrapper')

          const { language, code } = parseCodeBlock(text)
          const highlightedHtml = highlightCode(code, language)

          const codeContainer = document.createElement('div')
          codeContainer.className = 'vmd-code-container'
          codeContainer.style.cssText = `
            display: inline-flex;
            flex-direction: column;
            transform-origin: top left;
          `

          const langLabel = document.createElement('div')
          langLabel.className = 'vmd-code-lang ui-caption'
          langLabel.textContent = language
          codeContainer.appendChild(langLabel)

          const pre = document.createElement('pre')
          pre.className = 'vmd-box vmd-code hljs'
          pre.dataset.language = language
          pre.style.cssText = `
            white-space: pre;
            word-wrap: normal;
            overflow-wrap: normal;
            word-break: keep-all;
            display: inline-block;
            font-family: 'SF Mono', 'Fira Code', 'Consolas', 'CodexMono Emoji', monospace;
            font-size: 14px;
            line-height: 1.4;
            margin: 0;
            padding: 0;
            background: transparent;
            border: none;
            max-width: none;
            width: auto;
          `

          const codeEl = document.createElement('code')
          codeEl.className = `language-${language} hljs`
          codeEl.innerHTML = highlightedHtml
          pre.appendChild(codeEl)
          codeContainer.appendChild(pre)

          contentEl = codeContainer
        } else {
          wrapper.classList.add('vmd-box-ascii-wrapper')
          wrapper.classList.remove('vmd-box-table-wrapper', 'vmd-box-code-wrapper', 'vmd-box-mintlify-wrapper')

          const pre = document.createElement('pre')
          pre.className = 'vmd-box'
          pre.style.cssText = `
            white-space: pre;
            word-wrap: normal;
            overflow-wrap: normal;
            word-break: keep-all;
            display: inline-block;
            font-family: 'SF Mono', 'Fira Code', 'Consolas', 'CodexMono Emoji', monospace;
            font-size: 14px;
            line-height: 1.4;
            margin: 0;
            padding: 0;
            background: transparent;
            border: none;
            max-width: none;
            width: auto;
            transform-origin: top left;
          `
          pre.textContent = text
          contentEl = pre
        }

        wrapper.insertBefore(contentEl, wrapper.firstChild)
      }

      renderContent()

      const copyBtn = document.createElement('button')
      copyBtn.type = 'button'
      copyBtn.className = 'vmd-box-copy-btn ui-icon-button ui-icon-button--small ui-action-reveal'
      copyBtn.title = 'Copy to clipboard'
      copyBtn.setAttribute('aria-label', 'Copy to clipboard')
      const copyIcon = document.createElement('span')
      copyIcon.className = 'icon-copy'
      copyIcon.setAttribute('aria-hidden', 'true')
      copyBtn.appendChild(copyIcon)
      copyBtn.onclick = async (e) => {
        e.stopPropagation()
        try {
          await navigator.clipboard.writeText(currentNode.attrs.textContent || '')
          copyIcon.className = 'icon-check'
          copyBtn.setAttribute('aria-label', 'Copied to clipboard')
          setTimeout(() => {
            copyIcon.className = 'icon-copy'
            copyBtn.setAttribute('aria-label', 'Copy to clipboard')
          }, 1500)
        } catch (err) {
          console.error('Copy failed:', err)
        }
      }
      wrapper.appendChild(copyBtn)

      const showEditPopup = () => {
        if (currentBoxType === 'mintlify') {
          showMintlifyEditPopup()
          return
        }

        const content = document.createElement('div')
        content.className = 'box-editor'

        const toolbar = document.createElement('div')
        toolbar.className = 'box-editor__toolbar'

        const widthSelect = document.createElement('select')
        widthSelect.className = 'box-editor__select'
        widthSelect.setAttribute('aria-label', 'Width')
        const widthOptions = [
          { value: '95vw', label: 'W: Full' },
          { value: '80vw', label: 'W: 80%' },
          { value: '60vw', label: 'W: 60%' },
          { value: '800px', label: 'W: 800px' },
          { value: '600px', label: 'W: 600px' },
        ]
        widthOptions.forEach(opt => {
          const option = document.createElement('option')
          option.value = opt.value
          option.textContent = opt.label
          widthSelect.appendChild(option)
        })
        const savedWidth = localStorage.getItem('vmd-box-popup-width') || '95vw'
        widthSelect.value = savedWidth

        let dialog = null
        const setSize = () => {
          if (!dialog) return
          dialog.element.style.setProperty('--box-editor-width', widthSelect.value)
          dialog.element.style.setProperty('--box-editor-height', heightSelect.value)
        }

        widthSelect.onchange = () => {
          setSize()
          localStorage.setItem('vmd-box-popup-width', widthSelect.value)
        }

        const heightSelect = document.createElement('select')
        heightSelect.className = 'box-editor__select'
        heightSelect.setAttribute('aria-label', 'Height')
        const heightOptions = [
          { value: '92vh', label: 'H: Full' },
          { value: '80vh', label: 'H: 80%' },
          { value: '60vh', label: 'H: 60%' },
          { value: '500px', label: 'H: 500px' },
          { value: '400px', label: 'H: 400px' },
        ]
        heightOptions.forEach(opt => {
          const option = document.createElement('option')
          option.value = opt.value
          option.textContent = opt.label
          heightSelect.appendChild(option)
        })
        const savedHeight = localStorage.getItem('vmd-box-popup-height') || '92vh'
        heightSelect.value = savedHeight

        heightSelect.onchange = () => {
          setSize()
          localStorage.setItem('vmd-box-popup-height', heightSelect.value)
        }

        toolbar.appendChild(widthSelect)
        toolbar.appendChild(heightSelect)

        const paletteToggle = document.createElement('button')
        paletteToggle.type = 'button'
        paletteToggle.className = 'box-editor__tool'
        paletteToggle.textContent = '┛┏'
        paletteToggle.title = 'Character Palette'
        paletteToggle.setAttribute('aria-pressed', 'false')
        paletteToggle.disabled = true
        toolbar.appendChild(paletteToggle)

        const checkBtn = document.createElement('button')
        checkBtn.type = 'button'
        checkBtn.className = 'box-editor__tool'
        checkBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v17a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1H3"/><path d="m16 16 5 5"/><path d="m16 21 5-5"/></svg>'
        checkBtn.title = 'Monogrid: check box alignment'
        checkBtn.setAttribute('aria-label', checkBtn.title)
        checkBtn.disabled = true
        toolbar.appendChild(checkBtn)

        const fixBtn = document.createElement('button')
        fixBtn.type = 'button'
        fixBtn.className = 'box-editor__tool'
        fixBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v17a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1H3"/><path d="m16 19 2 2 4-4"/></svg>'
        fixBtn.title = 'Monogrid: auto-fix box alignment'
        fixBtn.setAttribute('aria-label', fixBtn.title)
        fixBtn.disabled = true
        toolbar.appendChild(fixBtn)

        const gridStatus = document.createElement('span')
        gridStatus.className = 'box-editor__status'
        gridStatus.setAttribute('role', 'status')
        toolbar.appendChild(gridStatus)

        const tauriInvoke = window.__TAURI__?.core?.invoke
        checkBtn.hidden = !tauriInvoke
        fixBtn.hidden = !tauriInvoke

        const editorContainer = document.createElement('div')
        editorContainer.className = 'box-editor__editor'
        const monacoContainer = document.createElement('div')
        monacoContainer.className = 'box-editor__surface'
        editorContainer.appendChild(monacoContainer)

        const rawText = currentNode.attrs.textContent || ''
        let monacoEditor = null
        let getEditorValue = () => rawText
        let closed = false
        let themeTimer = null
        let editorSelections = null
        const editorActions = []

        const isCode = currentBoxType === 'code' || /^```\w/.test(rawText.trim())
        let lang = 'plaintext'
        let initialValue = rawText
        if (isCode) {
          const parsed = parseCodeBlock(rawText)
          lang = parsed.language || 'plaintext'
          initialValue = parsed.code
        }

        const saveAndClose = () => {
          if (closed || !monacoEditor) return
          const newText = getEditorValue()
          const pos = getPos()
          if (typeof pos === 'number') {
            const { state } = editor.view
            const tr = state.tr
            const node = state.doc.nodeAt(pos)
            if (node && node.type.name === 'vmdBox') {
              tr.setNodeMarkup(pos, null, {
                ...node.attrs,
                textContent: newText,
              })
              editor.view.dispatch(tr)
            }
          }
          closePopup()
        }

        const closePopup = () => {
          if (closed) return
          closed = true
          clearTimeout(themeTimer)
          for (const action of editorActions) action.dispose()
          monacoEditor?.dispose()
          monacoEditor = null
          dialog?.close()
        }

        const runAlignment = async (fix) => {
          if (closed || !monacoEditor || !tauriInvoke || checkBtn.disabled) return
          monacoEditor.focus()
          const model = monacoEditor.getModel()
          if (!model) return
          const version = model.getVersionId()
          checkBtn.disabled = fixBtn.disabled = true
          gridStatus.textContent = fix ? 'Fixing alignment…' : 'Checking alignment…'
          delete gridStatus.dataset.tone
          try {
            const result = await tauriInvoke(fix ? 'monogrid_fix' : 'monogrid_check', {
              text: monacoEditor.getValue(),
            })
            if (closed || !monacoEditor) return
            if (model.getVersionId() !== version) {
              gridStatus.textContent = 'Text changed. Run alignment again.'
              gridStatus.dataset.tone = 'warning'
              return
            }
            if (fix) {
              if (result.content !== monacoEditor.getValue()) {
                const viewState = monacoEditor.saveViewState()
                monacoEditor.pushUndoStop()
                monacoEditor.executeEdits('monogrid', [{
                  range: model.getFullModelRange(),
                  text: result.content,
                }])
                monacoEditor.pushUndoStop()
                if (viewState) monacoEditor.restoreViewState(viewState)
              }
              gridStatus.textContent = result.fixed_count + ' fixed'
              gridStatus.dataset.tone = result.remaining_issues === 0 ? 'ok' : 'warning'
              monacoEditor.focus()
            } else {
              gridStatus.textContent = result.ok ? '✓ aligned' : result.issue_count + ' issues'
              gridStatus.dataset.tone = result.ok ? 'ok' : 'error'
            }
          } catch (error) {
            if (closed) return
            gridStatus.textContent = 'Alignment failed. Try again.'
            gridStatus.dataset.tone = 'error'
          } finally {
            if (!closed) checkBtn.disabled = fixBtn.disabled = false
          }
        }
        checkBtn.onclick = () => runAlignment(false)
        fixBtn.onclick = () => runAlignment(true)

        const palette = document.createElement('div')
        palette.className = 'vmd-box-char-palette ui-menu'
        palette.setAttribute('role', 'toolbar')
        palette.setAttribute('aria-label', 'Character palette')
        palette.hidden = true

        const setPaletteVisible = (visible, focusPalette = false) => {
          palette.hidden = !visible
          paletteToggle.setAttribute('aria-pressed', String(visible))
          if (monacoEditor) {
            const style = getComputedStyle(palette)
            const inset = parseFloat(style.bottom) || 0
            const gap = parseFloat(style.marginTop) || 0
            monacoEditor.updateOptions({ padding: { bottom: visible ? palette.offsetHeight + inset + gap : 0 } })
            if (visible && focusPalette) highlight(selRow, selCol, true)
            else monacoEditor.focus()
          }
        }
        paletteToggle.onclick = () => setPaletteVisible(palette.hidden, true)

        const charGroups = [
          { label: 'Thin',    chars: '─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼' },
          { label: 'Thick',   chars: '━ ┃ ┏ ┓ ┗ ┛ ┣ ┫ ┳ ┻ ╋' },
          { label: 'Double',  chars: '═ ║ ╔ ╗ ╚ ╝ ╠ ╣ ╦ ╩ ╬' },
          { label: 'Round',   chars: '╭ ╮ ╰ ╯' },
          { label: 'Block',   chars: '█ ▓ ▒ ░ ▀ ▄ ▌ ▐' },
          { label: 'Arrow',   chars: '→ ← ↑ ↓ ↔ ↕ ▶ ◀ ▲ ▼' },
          { label: 'Shape',   chars: '● ○ ◆ ◇ ■ □ ▸ ▹' },
          { label: 'Symbol',  chars: '✓ ✗ ⚡ … · • ─ ⎿ ⎾' },
        ]

        const rows = []
        let selRow = 0, selCol = 0

        const getBtn = (r, c) => rows[r] && rows[r][c] ? rows[r][c] : null

        const clearHighlight = () => {
          const prev = getBtn(selRow, selCol)
          if (prev) {
            prev.tabIndex = -1
            prev.setAttribute('aria-pressed', 'false')
          }
        }

        const highlight = (r, c, focus = false) => {
          clearHighlight()
          selRow = Math.max(0, Math.min(r, rows.length - 1))
          selCol = Math.max(0, Math.min(c, (rows[selRow] || []).length - 1))
          const btn = getBtn(selRow, selCol)
          if (btn) {
            btn.tabIndex = 0
            btn.setAttribute('aria-pressed', 'true')
            if (focus) btn.focus()
          }
        }

        const insertCharacter = (character) => {
          if (monacoEditor) {
            const selections = editorSelections || monacoEditor.getSelections()
            monacoEditor.focus()
            if (selections) monacoEditor.setSelections(selections)
            monacoEditor.pushUndoStop()
            monacoEditor.trigger('palette', 'type', { text: character })
            monacoEditor.pushUndoStop()
          }
        }

        charGroups.forEach((group, rowIndex) => {
          const row = document.createElement('div')
          row.className = 'vmd-character-row'
          row.setAttribute('role', 'group')
          row.setAttribute('aria-label', group.label)

          const label = document.createElement('span')
          label.className = 'vmd-character-label ui-caption'
          label.textContent = group.label
          row.appendChild(label)

          const rowBtns = []
          group.chars.split(' ').forEach((ch, colIndex) => {
            const btn = document.createElement('button')
            btn.type = 'button'
            btn.className = 'vmd-character-button ui-button ui-button--small'
            btn.tabIndex = -1
            btn.textContent = ch
            btn.title = ch + ' (U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + ')'
            btn.setAttribute('aria-label', group.label + ' ' + btn.title)
            btn.setAttribute('aria-pressed', 'false')
            btn.onfocus = () => highlight(rowIndex, colIndex)
            btn.onmousedown = (e) => {
              e.preventDefault()
              e.stopPropagation()
            }
            btn.onclick = (e) => {
              e.preventDefault()
              e.stopPropagation()
              highlight(rowIndex, colIndex)
              insertCharacter(ch)
            }
            rowBtns.push(btn)
            row.appendChild(btn)
          })

          rows.push(rowBtns)
          palette.appendChild(row)
        })
        highlight(0, 0)
        palette.addEventListener('pointerdown', (event) => event.stopPropagation())
        palette.addEventListener('mousedown', (event) => event.stopPropagation())

        palette.addEventListener('keydown', (event) => {
          if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
          const maxCol = rows[selRow].length - 1
          switch (event.key) {
            case 'ArrowRight': highlight(selRow, selCol < maxCol ? selCol + 1 : 0, true); break
            case 'ArrowLeft': highlight(selRow, selCol > 0 ? selCol - 1 : maxCol, true); break
            case 'ArrowDown': highlight(selRow < rows.length - 1 ? selRow + 1 : 0, selCol, true); break
            case 'ArrowUp': highlight(selRow > 0 ? selRow - 1 : rows.length - 1, selCol, true); break
            case 'Escape':
              monacoEditor?.focus()
              break
            default: return
          }
          event.preventDefault()
          event.stopPropagation()
        })

        const hints = document.createElement('div')
        hints.className = 'vmd-box-palette-hints'
        hints.textContent = 'Arrows move · Enter/Space insert · Esc returns to editor · Shift+F2 toggle'
        palette.appendChild(hints)

        editorContainer.appendChild(palette)
        content.appendChild(toolbar)
        content.appendChild(editorContainer)
        dialog = openDialog({
          title: isCode ? 'Edit code block' : 'Edit box',
          subtitle: /Mac|iPhone|iPad|iPod/.test(navigator.platform)
            ? 'Esc cancels · ⌘↵ saves' : 'Esc cancels · Ctrl+Enter saves',
          size: 'lg',
          className: 'dialog--box-editor',
          content,
          actions: [
            { label: 'Cancel', run: () => closePopup() },
            { label: 'Save', tone: 'primary', run: () => saveAndClose() },
          ],
          onDismiss: () => closePopup(),
        })
        dialog.buttons[1].disabled = true
        setSize()
        dialog.element.addEventListener('click', (event) => {
          const target = event.target
          if (target instanceof Element
            && !target.closest('button, select, input, textarea, a, [contenteditable], .monaco-editor')) {
            monacoEditor?.focus()
          }
        })
        dialog.element.addEventListener('keydown', (event) => {
          if (event.isComposing || event.defaultPrevented || event.altKey) return
          const primary = /Mac|iPhone|iPad|iPod/.test(navigator.platform)
            ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
          if (event.key === 'Enter' && primary && !event.shiftKey) {
            event.preventDefault()
            event.stopPropagation()
            saveAndClose()
          } else if (event.key === 'F2' && event.shiftKey && !event.metaKey && !event.ctrlKey) {
            event.preventDefault()
            event.stopPropagation()
            paletteToggle.click()
          }
        })

        const initMonaco = () => {
          if (closed || !editorContainer.isConnected) return
          if (window.themeManager && window.themeManager.applyThemeToMonaco) {
            const theme = window.themeManager.getCurrentTheme()
            const mode = window.themeManager.getCurrentMode()
            window.themeManager.applyThemeToMonaco(theme, mode)
          }

          monacoEditor = window.monaco.editor.create(monacoContainer, {
            value: initialValue,
            language: lang,
            theme: 'monolex-dynamic',
            automaticLayout: true,
            fontSize: 14,
            fontFamily: "var(--font-family-mono)",
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: 'off',
            lineNumbers: 'on',
            tabSize: 2,
            insertSpaces: true,
          })
          editorSelections = monacoEditor.getSelections()
          editorActions.push(monacoEditor.onDidChangeCursorSelection(() => {
            editorSelections = monacoEditor.getSelections()
          }))

          themeTimer = setTimeout(() => {
            if (!closed && window.monaco?.editor.setTheme) {
              window.monaco.editor.setTheme('monolex-dynamic')
            }
          }, 150)

          getEditorValue = () => {
            const code = monacoEditor.getValue()
            if (isCode) {
              const fence = rawText.match(/^```[^\n]*/)?.[0] || '```' + lang
              return fence + '\n' + code + '\n```'
            }
            return code
          }

          const KM = window.monaco.KeyMod, KC = window.monaco.KeyCode
          editorActions.push(monacoEditor.addAction({
            id: 'vmd-box.cancel', label: 'Cancel code block edit',
            keybindings: [KC.Escape],
            precondition: 'editorTextFocus && !suggestWidgetVisible && !findWidgetVisible && !renameInputVisible && !inSnippetMode',
            run: closePopup,
          }))
          editorActions.push(monacoEditor.addAction({
            id: 'vmd-box.save', label: 'Save code block',
            keybindings: [KM.CtrlCmd | KC.Enter], precondition: 'editorTextFocus',
            run: saveAndClose,
          }))
          editorActions.push(monacoEditor.addAction({
            id: 'vmd-box.palette', label: 'Toggle character palette',
            keybindings: [KM.Shift | KC.F2], precondition: 'editorTextFocus',
            run: () => paletteToggle.click(),
          }))
          paletteToggle.disabled = false
          checkBtn.disabled = fixBtn.disabled = false
          dialog.buttons[1].disabled = false
          setPaletteVisible(true)
        }

        const loadFailed = () => {
          if (closed) return
          gridStatus.textContent = 'Editor could not load. Close and reopen to retry.'
          gridStatus.dataset.tone = 'error'
        }
        requestAnimationFrame(() => {
          if (closed) return
          if (window.monaco) {
            try { initMonaco() } catch (error) { loadFailed() }
          } else {
            const script = document.createElement('script')
            script.src = '/lib/monaco-editor/vs/loader.js'
            script.onerror = loadFailed
            script.onload = () => {
              if (closed) return
              window.require.config({ paths: { vs: '/lib/monaco-editor/vs' } })
              window.require(['vs/editor/editor.main'], () => {
                try { initMonaco() } catch (error) { loadFailed() }
              }, loadFailed)
            }
            document.head.appendChild(script)
          }
        })
      }

      const showMintlifyEditPopup = () => {
        const text = currentNode.attrs.textContent || ''
        const { name, props, content } = parseMintlifyComponent(text)
        openMintlifyForm({
          name,
          props,
          content,
          text,
          onSave: (newText) => {
            const pos = getPos()
            if (typeof pos === 'number') {
              const { state } = editor.view
              const tr = state.tr
              const node = state.doc.nodeAt(pos)
              if (node && node.type.name === 'vmdBox') {
                tr.setNodeMarkup(pos, null, {
                  ...node.attrs,
                  textContent: newText,
                  boxType: 'mintlify',
                  componentName: name,
                })
                editor.view.dispatch(tr)
              }
            }
          },
        })
      }

      wrapper.onclick = (e) => {
        e.preventDefault()
        e.stopPropagation()
        showEditPopup()
      }

      wrapper.tabIndex = 0
      wrapper.onkeydown = (e) => {
        if (e.key === 'Enter' && e.target === wrapper) {
          e.preventDefault()
          e.stopPropagation()
          showEditPopup()
        }
      }

      let originalWidth = null

      const updateScale = () => {
        if (!contentEl) return

        if (currentBoxType === 'mintlify') {
          wrapper.style.height = 'auto'
          wrapper.style.overflowX = 'visible'
          contentEl.style.transform = 'none'
          return
        }

        const wrapperStyle = window.getComputedStyle(wrapper)
        const paddingLeft = parseFloat(wrapperStyle.paddingLeft) || 0
        const paddingRight = parseFloat(wrapperStyle.paddingRight) || 0
        const wrapperInnerWidth = wrapper.clientWidth - paddingLeft - paddingRight

        if (wrapperInnerWidth <= 0) return

        let measureEl = contentEl
        if (currentBoxType === 'table') {
          measureEl = contentEl.querySelector('table') || contentEl
        } else if (currentBoxType === 'code') {
          measureEl = contentEl.querySelector('pre') || contentEl
        }

        const transformEl = contentEl

        if (originalWidth === null) {
          transformEl.style.transform = 'scale(1)'
          measureEl.style.width = 'max-content'
          originalWidth = measureEl.scrollWidth
          measureEl.style.width = 'auto'
        }

        if (originalWidth <= 0) return

        let scale = wrapperInnerWidth / originalWidth
        if (scale > 1) scale = 1

        wrapper.style.overflowX = 'hidden'
        transformEl.style.transform = `scale(${scale})`
        transformEl.style.transformOrigin = 'top left'

        const paddingTop = parseFloat(wrapperStyle.paddingTop) || 0
        const paddingBottom = parseFloat(wrapperStyle.paddingBottom) || 0
        const scaledHeight = contentEl.scrollHeight * scale + paddingTop + paddingBottom
        wrapper.style.height = scaledHeight + 'px'
      }

      const resizeObserver = new ResizeObserver(() => {
        originalWidth = null
        updateScale()
      })

      requestAnimationFrame(() => {
        resizeObserver.observe(wrapper)
        updateScale()
      })

      return {
        dom: wrapper,

        stopEvent(event) {
          return event.target instanceof window.Node && copyBtn.contains(event.target)
        },

        update(updatedNode) {
          if (updatedNode.type.name !== 'vmdBox') return false
          currentNode = updatedNode
          renderContent()
          originalWidth = null
          requestAnimationFrame(updateScale)
          return true
        },

        destroy() {
          resizeObserver.disconnect()
        },
      }
    }
  },

  addProseMirrorPlugins() {
    const extensionThis = this

    return [
      new Plugin({
        key: new PluginKey('vmdBoxPaste'),
        props: {
          handlePaste(view, event, slice) {
            const text = event.clipboardData?.getData('text/plain')
            if (!text) return false

            if (detectMintlifyComponent(text)) {
              return false
            }

            if (shouldBeVmdBox(text)) {
              const { tr } = view.state
              const node = view.state.schema.nodes.vmdBox.create({
                textContent: text,
                language: 'ascii',
              })

              const transaction = tr.replaceSelectionWith(node)
              view.dispatch(transaction)

              return true
            }

            return false
          },
        },
      }),
    ]
  },
})

export default VmdBox
