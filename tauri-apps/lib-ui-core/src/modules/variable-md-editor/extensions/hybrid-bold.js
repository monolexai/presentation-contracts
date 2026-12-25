import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const STATE = {
  NORMAL: 0,
  ONE_STAR: 1,
  TWO_STAR: 2,
  THREE_STAR: 3,
  IN_ITALIC: 10,
  IN_BOLD: 20,
  IN_BOLDITALIC: 30
}

function parseMarkdownRanges(text, basePos) {
  const ranges = []
  let state = STATE.NORMAL
  let markerStart = -1
  let contentStart = -1

  for (let i = 0; i <= text.length; i++) {
    const char = i < text.length ? text[i] : '\0'

    switch (state) {
      case STATE.NORMAL:
        if (char === '*') {
          markerStart = i
          state = STATE.ONE_STAR
        }
        break

      case STATE.ONE_STAR:
        if (char === '*') {
          state = STATE.TWO_STAR
        } else if (char !== '\0' && char !== ' ' && char !== '\n') {
          contentStart = i
          state = STATE.IN_ITALIC
        } else {
          state = STATE.NORMAL
        }
        break

      case STATE.TWO_STAR:
        if (char === '*') {
          state = STATE.THREE_STAR
        } else if (char !== '\0' && char !== ' ' && char !== '\n') {
          contentStart = i
          state = STATE.IN_BOLD
        } else {
          state = STATE.NORMAL
        }
        break

      case STATE.THREE_STAR:
        if (char !== '\0' && char !== ' ' && char !== '\n' && char !== '*') {
          contentStart = i
          state = STATE.IN_BOLDITALIC
        } else {
          state = STATE.NORMAL
        }
        break

      case STATE.IN_ITALIC:
        if (char === '*' && i > contentStart) {
          const nextChar = i + 1 < text.length ? text[i + 1] : '\0'
          if (nextChar !== '*') {
            ranges.push({
              type: 'italic',
              openStart: basePos + markerStart,
              openEnd: basePos + contentStart,
              contentStart: basePos + contentStart,
              contentEnd: basePos + i,
              closeStart: basePos + i,
              closeEnd: basePos + i + 1
            })
            state = STATE.NORMAL
          }
        } else if (char === '\0' || char === '\n') {
          state = STATE.NORMAL
        }
        break

      case STATE.IN_BOLD:
        if (char === '*') {
          const nextChar = i + 1 < text.length ? text[i + 1] : '\0'
          if (nextChar === '*' && i > contentStart) {
            ranges.push({
              type: 'bold',
              openStart: basePos + markerStart,
              openEnd: basePos + contentStart,
              contentStart: basePos + contentStart,
              contentEnd: basePos + i,
              closeStart: basePos + i,
              closeEnd: basePos + i + 2
            })
            state = STATE.NORMAL
            i++
          }
        } else if (char === '\0' || char === '\n') {
          state = STATE.NORMAL
        }
        break

      case STATE.IN_BOLDITALIC:
        if (char === '*') {
          const next1 = i + 1 < text.length ? text[i + 1] : '\0'
          const next2 = i + 2 < text.length ? text[i + 2] : '\0'
          if (next1 === '*' && next2 === '*' && i > contentStart) {
            ranges.push({
              type: 'bolditalic',
              openStart: basePos + markerStart,
              openEnd: basePos + contentStart,
              contentStart: basePos + contentStart,
              contentEnd: basePos + i,
              closeStart: basePos + i,
              closeEnd: basePos + i + 3
            })
            state = STATE.NORMAL
            i += 2
          }
        } else if (char === '\0' || char === '\n') {
          state = STATE.NORMAL
        }
        break
    }
  }

  return ranges
}

function buildDecorations(doc) {
  const decorations = []

  doc.descendants((node, pos) => {
    if (!node.isTextblock) return

    let fullText = ''
    const textNodes = []

    node.forEach((child, offset) => {
      if (child.isText) {
        textNodes.push({ text: child.text, start: pos + 1 + offset })
        fullText += child.text
      }
    })

    if (!fullText) return

    const ranges = parseMarkdownRanges(fullText, pos + 1)

    for (const range of ranges) {
      decorations.push(
        Decoration.inline(range.openStart, range.openEnd, { class: 'md-syntax' })
      )

      let contentClass = ''
      if (range.type === 'italic') contentClass = 'md-italic'
      else if (range.type === 'bold') contentClass = 'md-bold'
      else if (range.type === 'bolditalic') contentClass = 'md-bolditalic'

      decorations.push(
        Decoration.inline(range.contentStart, range.contentEnd, { class: contentClass })
      )

      decorations.push(
        Decoration.inline(range.closeStart, range.closeEnd, { class: 'md-syntax' })
      )
    }
  })

  return DecorationSet.create(doc, decorations)
}

function findRangeAtCursor(doc, pos) {
  const $pos = doc.resolve(pos)
  const parent = $pos.parent

  if (!parent.isTextblock) return null

  let fullText = ''
  parent.forEach((child) => {
    if (child.isText) fullText += child.text
  })

  if (!fullText) return null

  const blockStart = $pos.start()
  const cursorOffset = pos - blockStart

  const ranges = parseMarkdownRanges(fullText, blockStart)

  for (const range of ranges) {
    const openStartOffset = range.openStart - blockStart
    const openEndOffset = range.openEnd - blockStart
    const closeStartOffset = range.closeStart - blockStart
    const closeEndOffset = range.closeEnd - blockStart

    if (cursorOffset > openStartOffset && cursorOffset <= openEndOffset) {
      return { ...range, side: 'open' }
    }

    if (cursorOffset > closeStartOffset && cursorOffset <= closeEndOffset) {
      return { ...range, side: 'close' }
    }
  }

  return null
}

export const HybridMarkdownInline = Extension.create({
  name: 'hybridMarkdownInline',

  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { state } = editor
        const { selection } = state
        const { $from, empty } = selection

        if (!empty) return false

        const pos = $from.pos
        const result = findRangeAtCursor(state.doc, pos)

        if (!result) return false

        const { tr } = state

        tr.delete(result.closeEnd - 1, result.closeEnd)

        tr.delete(result.openEnd - 1, result.openEnd)

        editor.view.dispatch(tr)
        return true
      },
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('hybridMarkdownInline'),
        state: {
          init(_, { doc }) {
            return buildDecorations(doc)
          },
          apply(tr, oldDecorations) {
            if (tr.docChanged) {
              return buildDecorations(tr.doc)
            }
            return oldDecorations
          },
        },
        props: {
          decorations(state) {
            return this.getState(state)
          },
        },
      }),
    ]
  },
})

export default HybridMarkdownInline
