import { Node, mergeAttributes } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { parseMdxToHtmlSync, renderMermaidDiagrams } from '../../mdx/mdx-parser'
import { openMintlifyForm } from './mintlify-form'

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

export const MintlifyBlock = Node.create({
  name: 'mintlifyBlock',

  group: 'block',

  atom: true,

  selectable: true,

  draggable: true,

  addAttributes() {
    return {
      content: {
        default: '',
        parseHTML: element => {
          const pre = element.querySelector('pre.mintlify-source')
          return pre ? pre.textContent || '' : element.textContent || ''
        },
      },
      componentName: {
        default: '',
        parseHTML: element => element.getAttribute('data-component') || '',
      },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div.mintlify-block-wrapper',
      },
    ]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({
        class: 'mintlify-block-wrapper',
        'data-component': node.attrs.componentName,
      }, HTMLAttributes),
      ['pre', { class: 'mintlify-source', style: 'display:none' }, node.attrs.content],
    ]
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      let currentNode = node

      const wrapper = document.createElement('div')
      wrapper.className = 'mintlify-block-wrapper'
      wrapper.dataset.component = currentNode.attrs.componentName || ''

      const contentEl = document.createElement('div')
      contentEl.className = 'mintlify-block-content'

      const renderContent = () => {
        const text = currentNode.attrs.content || ''
        wrapper.dataset.component = detectMintlifyComponent(text) || ''
        try {
          contentEl.innerHTML = parseMdxToHtmlSync(text)
          renderMermaidDiagrams(contentEl)
        } catch (e) {
          console.error('[MintlifyBlock] Render error:', e)
          contentEl.innerHTML = `<pre class="mintlify-error">${text}</pre>`
        }
      }

      renderContent()
      wrapper.appendChild(contentEl)

      const showEditPopup = () => {
        const text = currentNode.attrs.content || ''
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
              if (node && node.type.name === 'mintlifyBlock') {
                const comp = detectMintlifyComponent(newText)
                tr.setNodeMarkup(pos, null, {
                  content: newText,
                  componentName: comp || '',
                })
                editor.view.dispatch(tr)
              }
            }
          },
        })
      }

      wrapper.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        showEditPopup()
      })

      return {
        dom: wrapper,

        update(updatedNode) {
          if (updatedNode.type.name !== 'mintlifyBlock') return false
          currentNode = updatedNode
          renderContent()
          return true
        },
      }
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('mintlifyBlockPaste'),
        props: {
          handlePaste(view, event) {
            const text = event.clipboardData?.getData('text/plain')
            if (!text) return false

            const comp = detectMintlifyComponent(text)
            if (comp) {
              const { tr } = view.state
              const node = view.state.schema.nodes.mintlifyBlock.create({
                content: text.trim(),
                componentName: comp,
              })
              view.dispatch(tr.replaceSelectionWith(node))
              return true
            }

            return false
          },
        },
      }),
    ]
  },
})

export default MintlifyBlock
