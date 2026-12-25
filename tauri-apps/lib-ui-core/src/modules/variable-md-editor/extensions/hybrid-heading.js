import { Node, mergeAttributes } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

function getMarker(level) {
  return '#'.repeat(level) + ' '
}

function getMarkerClass(level) {
  return `h${level}-mark`
}

function isTreeModeEnabled() {
  const container = document.querySelector('.variable-md-editor-container')
  return container?.classList.contains('vmd-heading-tree') || false
}

export const HybridHeading = Node.create({
  name: 'heading',

  addOptions() {
    return {
      levels: [1, 2, 3, 4, 5, 6],
      HTMLAttributes: {},
    }
  },

  content: 'inline*',
  group: 'block',
  defining: true,

  addAttributes() {
    return {
      level: {
        default: 1,
        rendered: false,
      },
    }
  },

  parseHTML() {
    return this.options.levels.map((level) => ({
      tag: `h${level}`,
      attrs: { level },
    }))
  },

  renderHTML({ node, HTMLAttributes }) {
    const level = node.attrs.level
    const hasLevel = this.options.levels.includes(level)
    const nodeLevel = hasLevel ? level : this.options.levels[0]

    return [
      `h${nodeLevel}`,
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        class: `hybrid-heading h${nodeLevel}`,
        'data-level': nodeLevel,
      }),
      0,
    ]
  },

  addCommands() {
    return {
      setHeading: attributes => ({ commands }) => {
        if (!this.options.levels.includes(attributes.level)) {
          return false
        }
        return commands.setNode(this.name, attributes)
      },
      toggleHeading: attributes => ({ commands }) => {
        if (!this.options.levels.includes(attributes.level)) {
          return false
        }
        return commands.toggleNode(this.name, 'paragraph', attributes)
      },
    }
  },

  addKeyboardShortcuts() {
    const levelShortcuts = this.options.levels.reduce((shortcuts, level) => ({
      ...shortcuts,
      [`Mod-Alt-${level}`]: () => this.editor.commands.toggleHeading({ level }),
    }), {})

    return {
      ...levelShortcuts,

      Backspace: ({ editor }) => {
        const { state } = editor
        const { selection } = state
        const { $from, empty } = selection

        if (!empty || $from.parentOffset !== 0) {
          return false
        }

        const node = $from.parent
        if (node.type.name !== 'heading') {
          return false
        }

        const currentLevel = node.attrs.level

        if (currentLevel > 1) {
          return editor.commands.setHeading({ level: currentLevel - 1 })
        }

        return editor.commands.setParagraph()
      },
    }
  },

  addInputRules() {
    const extensionThis = this
    return this.options.levels.map((level) => {
      return {
        find: new RegExp(`^(#{${level}})\\s$`),
        handler: ({ state, range, match }) => {
          const { tr } = state
          const $start = state.doc.resolve(range.from)

          if ($start.parentOffset !== 0) {
            return null
          }

          const parentNode = $start.parent
          const isInHeading = parentNode.type.name === 'heading'
          const currentLevel = isInHeading ? parentNode.attrs.level : 0

          const newLevel = currentLevel + level
          const maxLevel = Math.max(...extensionThis.options.levels)

          const finalLevel = Math.min(newLevel, maxLevel)

          tr.delete(range.from, range.to)
          tr.setBlockType(range.from, range.from, extensionThis.type, { level: finalLevel })

          return tr
        },
      }
    })
  },

  addProseMirrorPlugins() {
    const extensionThis = this

    return [
      new Plugin({
        key: new PluginKey('hybridHeadingMarkers'),
        props: {
          decorations(state) {
            const { doc } = state
            const decorations = []

            doc.descendants((node, pos) => {
              if (node.type.name === 'heading') {
                const level = node.attrs.level
                const marker = getMarker(level)
                const markerClass = getMarkerClass(level)

                const widget = Decoration.widget(pos + 1, () => {
                  const span = document.createElement('span')
                  span.className = `syntax ${markerClass} h-marker`
                  span.textContent = marker
                  span.contentEditable = 'false'
                  return span
                }, {
                  side: -1,
                  key: `heading-marker-${pos}-level-${level}`,
                })

                decorations.push(widget)
              }
            })

            return DecorationSet.create(doc, decorations)
          },
        },
      }),

      new Plugin({
        key: new PluginKey('hybridHeadingTreeGutter'),
        props: {
          decorations(state) {
            const { doc } = state
            const decorations = []
            const treeMode = isTreeModeEnabled()

            if (!treeMode) {
              return DecorationSet.empty
            }

            let currentLevel = 0
            let maxLevel = 0

            doc.descendants((node, pos) => {
              if (node.isBlock && !node.type.spec.group?.includes('inline')) {
                const nodeTypeName = node.type.name
                if (nodeTypeName === 'doc') return

                let levelToUse = currentLevel + 1
                if (node.type.name === 'heading') {
                  const headingLevel = node.attrs.level
                  levelToUse = headingLevel
                  currentLevel = headingLevel
                  maxLevel = Math.max(maxLevel, headingLevel)
                }

                const deco = Decoration.node(pos, pos + node.nodeSize, {
                  class: `tree-level tree-level-${levelToUse}`,
                  'data-tree-level': levelToUse,
                })
                decorations.push(deco)
              }
            })

            const container = document.querySelector('.variable-md-editor-container')
            if (container) {
              const styles = getComputedStyle(container)
              const lineUnit = parseInt(styles.getPropertyValue('--tree-line-unit')) || 8
              const gutterGap = parseInt(styles.getPropertyValue('--tree-gutter-gap')) || 4
              const editorPaddingX = parseInt(styles.getPropertyValue('--vmd-editor-padding-x')) || 48

              const gutterWidth = (maxLevel + 1) * lineUnit
              container.style.setProperty('--tree-gutter-width', `${gutterWidth}px`)

              const actualPadding = Math.max(editorPaddingX, gutterWidth + gutterGap * 2)
              container.style.setProperty('--tree-actual-padding', `${actualPadding}px`)
            }

            return DecorationSet.create(doc, decorations)
          },
        },
      }),
    ]
  },
})

export default HybridHeading
