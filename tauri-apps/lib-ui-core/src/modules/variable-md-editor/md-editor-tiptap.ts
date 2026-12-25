import { invoke } from "@tauri-apps/api/core"
import { save } from "@tauri-apps/plugin-dialog"
import { createVariableMDEditor, type VariableMDEditor } from './core'
import { buildFontFamily as buildFontFamilyUtil } from '../misc/variable-md-utils'
import type { EditorSession } from '../misc/document-session'
import { HEADING_COLOR_PREF_KEY, HEADING_MODE_EVENT, HEADING_TREE_PREF_KEY } from '../misc/variable-md-tree'
import { getNativeMdViewer } from '../viewer/native-md-viewer-holder'
import { updateNarrowModeCSS } from '../misc/fonts-mdviewer'
import './outline.css'

interface TocItem {
  level: number
  text: string
  id: string
  line: number
}

const FORMAT_ROW_PREF_KEY = 'vmd-format-row-shown'

function reasonOf(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err)
  return text.trim() === '' ? 'the write failed' : text
}

class MDEditorTiptap {
  session: EditorSession | null = null
  private currentFile: string | null = null
  private originalContent = ""
  private isModified = false
  private container: HTMLElement | null = null
  private wrapper: HTMLElement | null = null
  private vmdEditor: VariableMDEditor | null = null
  private tocUpdateTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {}

  private readonly onHeadingMode = (): void => {
    this.applyHeadingColorPreference()
    this.applyHeadingTreePreference()
    this.vmdEditor?.editor.view?.dispatch(
      this.vmdEditor.editor.view.state.tr.setMeta('forceUpdate', true)
    )
  }

  async init(filePath: string, container: HTMLElement, content: string): Promise<void> {
    this.currentFile = filePath
    this.originalContent = content
    this.container = container

    container.innerHTML = ""
    container.classList.add("variable-md-editor-container")

    const wrapper = document.createElement('div')
    wrapper.className = 'md-editor-tiptap-wrapper'

    const editorContainer = document.createElement('div')
    editorContainer.className = 'md-editor-tiptap-content'
    wrapper.appendChild(editorContainer)

    container.appendChild(wrapper)
    this.wrapper = wrapper

    this.vmdEditor = createVariableMDEditor(editorContainer, content, filePath)

    this.vmdEditor.editor.on('update', () => {
      if (!this.isModified) {
        this.isModified = true
        this.session?.changed(true)
      }
      this.debouncedTocUpdate()
    })

    this.updateTocFromRust()

    this.bindKeyboardShortcuts()

    document.addEventListener(HEADING_MODE_EVENT, this.onHeadingMode)

    this.applyHeadingColorPreference()
    this.applyHeadingTreePreference()
    this.applyFormatRow()

    this.applyStoredHeadingSettings()

    this.session?.attach({
      save: () => this.save(),
      close: () => this.close(),
      text: () => this.getPlainText(),
      reload: () => this.reloadFromDisk(),
      saveAs: () => this.saveAs(),
      rename: (name: string) => this.rename(name),
      formatRow: {
        shown: () => this.formatRowShown(),
        toggle: () => this.toggleFormatRow(),
      },
      heading: () => this.caretHeading(),
    })
  }

  private bindKeyboardShortcuts(): void {
    if (!this.wrapper) return

    const mac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform)
    this.wrapper.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return
      const leaveChord = !e.altKey && !e.shiftKey && e.code === 'KeyE' &&
        (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        e.stopPropagation()
        void this.save()
      } else if (e.key === 'Escape' || leaveChord) {
        e.preventDefault()
        e.stopPropagation()
        this.cancel()
      }
    })
  }

  private formatRowShown(): boolean {
    try {
      return localStorage.getItem(FORMAT_ROW_PREF_KEY) === 'true'
    } catch {
      return false
    }
  }

  private toggleFormatRow(): void {
    try {
      localStorage.setItem(FORMAT_ROW_PREF_KEY, this.formatRowShown() ? 'false' : 'true')
    } catch {   }
    this.applyFormatRow()
  }

  private applyFormatRow(): void {
    const row = this.wrapper?.querySelector<HTMLElement>('#vmd-toolbar')
    if (row) row.hidden = !this.formatRowShown()
  }

  private reloadFromDisk(): void {
    const path = this.currentFile
    this.close()
    if (path) void getNativeMdViewer()?.loadFile(path, { skipHistory: true })
  }

  private applyHeadingColorPreference(): void {
    if (!this.container) return
    let enabled = true
    try {
      enabled = localStorage.getItem(HEADING_COLOR_PREF_KEY) !== 'false'
    } catch {   }
    this.container.classList.toggle('vmd-dynamic-headings', enabled)
  }

  private applyHeadingTreePreference(): void {
    if (!this.container) return
    let enabled = false
    try {
      enabled = localStorage.getItem(HEADING_TREE_PREF_KEY) === 'true'
    } catch {   }
    this.container.classList.toggle('vmd-heading-tree', enabled)
  }

  private applyStoredHeadingSettings(): void {
    if (!this.container) return

    const tiptap = this.container.querySelector('.tiptap') as HTMLElement | null

    const fontSize = localStorage.getItem('mdViewerFontSize')
    if (tiptap) {
      if (fontSize) this.container.style.setProperty('--vmd-user-font-size', fontSize + 'px')
      else this.container.style.removeProperty('--vmd-user-font-size')
    }

    const fontWeight = localStorage.getItem('mdViewerFontWeight')
    if (fontWeight) this.container.style.setProperty('--vmd-user-font-weight', fontWeight)
    else this.container.style.removeProperty('--vmd-user-font-weight')

    const lineHeight = localStorage.getItem('mdViewerLineHeight')
    if (lineHeight) this.container.style.setProperty('--vmd-user-line-height', lineHeight)
    else this.container.style.removeProperty('--vmd-user-line-height')

    const fallbackFont = localStorage.getItem('mdViewerFontFamily') || ''
    if (fallbackFont && tiptap) {
      const fontFamily = this.buildFontFamily(fallbackFont)
      this.container.style.setProperty('--vmd-user-font-family', fontFamily)
    }

    const ligatures = localStorage.getItem('mdViewerFontLigatures')
    if (tiptap) {
      if (ligatures === 'true') {
        tiptap.style.fontVariantLigatures = 'common-ligatures contextual'
        tiptap.style.fontFeatureSettings = '"liga" 1, "calt" 1'
      } else if (ligatures === 'false') {
        tiptap.style.fontVariantLigatures = 'none'
        tiptap.style.fontFeatureSettings = '"liga" 0, "calt" 0'
      }
    }

    const opacity = localStorage.getItem('mdViewerOpacity') || '75'
    const lightnessAdjust = Math.round((parseInt(opacity) - 100) * 0.5)
    this.container.style.setProperty('--md-lightness-adjust', String(lightnessAdjust))

    const headingFont = localStorage.getItem('mdViewerHeadingFontFamily')
    if (tiptap && headingFont) {
      const headingFontFamily = this.buildFontFamily(headingFont)
      const headings = tiptap.querySelectorAll('h1, h2, h3, h4, h5, h6') as NodeListOf<HTMLElement>
      headings.forEach(h => h.style.setProperty('--vmd-user-heading-font-family', headingFontFamily))
      this.container.style.setProperty('--vmd-heading-font', headingFontFamily)
    }

    const h1Scale = localStorage.getItem('mdViewerH1Scale')
    const h1Chars = localStorage.getItem('mdViewerH1Chars') || '20'
    const charsStep = localStorage.getItem('mdViewerHeadingCharsStep') || '4'

    if (h1Scale) {
      const scale = Number(h1Scale)
      this.container.style.setProperty('--vmd-h1-scale', h1Scale)
      this.container.style.setProperty('--vmd-font-h1', `${scale}em`)
      this.container.style.setProperty('--vmd-font-h2', `${1 + (scale - 1) * 0.8}em`)
      this.container.style.setProperty('--vmd-font-h3', `${1 + (scale - 1) * 0.6}em`)
      this.container.style.setProperty('--vmd-font-h4', `${1 + (scale - 1) * 0.4}em`)
      this.container.style.setProperty('--vmd-font-h5', `${1 + (scale - 1) * 0.2}em`)
      this.container.style.setProperty('--vmd-font-h6', '1em')
    }
    this.container.style.setProperty('--vmd-h1-chars', h1Chars)
    this.container.style.setProperty('--vmd-heading-chars-step', charsStep)

    const breakpoint = parseInt(localStorage.getItem('mdViewerNarrowBreakpoint') || '500', 10)
    updateNarrowModeCSS(breakpoint)
  }

  private buildFontFamily(baseFonts: string): string {
    return buildFontFamilyUtil(baseFonts)
  }

  getPlainText(): string {
    return this.vmdEditor?.getContent() || ""
  }

  async save(): Promise<void> {
    if (!this.currentFile) {
      return this.saveAs()
    }

    const path = this.currentFile
    const content = this.getPlainText()

    try {
      await invoke("write_file", { path, content })

      this.originalContent = content
      this.isModified = false

      this.session?.saved(path, content)
    } catch (err) {
      this.session?.say({ kind: 'not-saved', reason: reasonOf(err) })
    }
  }

  async saveAs(): Promise<void> {
    const content = this.getPlainText()

    try {
      const filePath = await save({
        defaultPath: this.currentFile ?? undefined,
        filters: [
          { name: "Markdown Files", extensions: ["md", "markdown"] },
          { name: "Text Files", extensions: ["txt"] },
          { name: "All Files", extensions: ["*"] },
        ],
      })

      if (!filePath) {
        return
      }

      await invoke("write_file", { path: filePath, content: content })

      this.currentFile = filePath
      this.originalContent = content
      this.isModified = false

      this.session?.saved(filePath, content)
    } catch (err) {
      this.session?.say({ kind: 'not-saved', reason: reasonOf(err) })
    }
  }

  async rename(newName: string): Promise<void> {
    const oldPath = this.currentFile
    if (!oldPath || newName.trim() === '') return

    const parts = oldPath.split("/")
    parts[parts.length - 1] = newName.trim()
    const newPath = parts.join("/")
    if (newPath === oldPath) return

    try {
      await invoke("fs_rename", { oldPath, newPath })

      this.currentFile = newPath

      this.session?.renamed(newPath)
    } catch (err) {
      this.session?.say({ kind: 'not-renamed', reason: reasonOf(err) })
    }
  }

  cancel(): void {
    if (this.session) {
      void this.session.leave()
      return
    }
    this.close()
  }

  private caretHeading(): string | null {
    const editor = this.vmdEditor?.editor
    const state = editor?.state
    if (!state) return null
    const at = state.selection.from
    let found: string | null = null
    state.doc.descendants((node: typeof state.doc, pos: number) => {
      if (pos > at) return false
      if (node.type.name === 'heading') found = node.textContent.trim()
      return true
    })
    return found
  }

  close(): void {
    this.dispose()

    if (this.container) {
      this.container.innerHTML = ""
      this.container.classList.remove("variable-md-editor-container")
    }

    this.session?.closed()
  }

  private dispose(): void {
    if (this.tocUpdateTimer) {
      clearTimeout(this.tocUpdateTimer)
      this.tocUpdateTimer = null
    }

    if (this.vmdEditor) {
      this.vmdEditor.destroy()
      this.vmdEditor = null
    }

    document.removeEventListener(HEADING_MODE_EVENT, this.onHeadingMode)
  }

  private debouncedTocUpdate(): void {
    if (this.tocUpdateTimer) {
      clearTimeout(this.tocUpdateTimer)
    }
    this.tocUpdateTimer = setTimeout(() => {
      this.updateTocFromRust()
    }, 150)
  }

  private async updateTocFromRust(): Promise<void> {
    if (!this.vmdEditor) return

    try {
      const content = this.vmdEditor.getContent()
      const tocItems = await invoke<TocItem[]>('parse_markdown_toc', { content })
      this.renderToc(tocItems)
    } catch (err) {
    }
  }

  private renderToc(items: TocItem[]): void {
    const tocContainer = document.getElementById('md-toc-container')
    if (!tocContainer) return

    if (items.length === 0) {
      tocContainer.innerHTML = '<div class="empty-state-gray">No headers found in this document</div>'
      return
    }

    tocContainer.innerHTML = ''
    const tocContent = document.createElement('div')
    tocContent.className = 'toc-content'

    items.forEach((item) => {
      const tocItem = document.createElement('button')
      tocItem.type = 'button'
      tocItem.className = `toc-item toc-item-h${item.level} ui-row vmd-outline-row`
      tocItem.dataset.headerId = item.id
      tocItem.dataset.headerLevel = String(item.level)
      tocItem.dataset.line = String(item.line)
      tocItem.title = 'Click to navigate'

      const depth = item.level - 1
      let prefix = ''
      if (depth > 0) {
        prefix = '│ '
        for (let i = 1; i < depth; i++) {
          prefix += '│ '
        }
      }

      const asciiSpan = document.createElement('span')
      asciiSpan.className = 'vmd-outline-guide'
      asciiSpan.setAttribute('aria-hidden', 'true')
      asciiSpan.textContent = prefix
      asciiSpan.style.inlineSize = prefix ? `${prefix.length}ch` : '0'

      const textSpan = document.createElement('span')
      textSpan.className = 'vmd-outline-text'
      textSpan.textContent = item.text

      tocItem.appendChild(asciiSpan)
      tocItem.appendChild(textSpan)

      tocItem.addEventListener('click', () => {
        this.navigateToLine(item.line, item.text)
      })

      tocContent.appendChild(tocItem)
    })

    tocContainer.appendChild(tocContent)
  }

  private navigateToLine(lineNum: number, headingText: string): void {
    this.searchAndNavigate(headingText)
  }

  searchAndNavigate(searchText: string): void {
    if (!searchText || !this.vmdEditor) return

    const editor = this.vmdEditor.editor
    const { doc } = editor.state
    const searchLower = searchText.replace(/^\s*#{1,6}\s+/, '').toLowerCase().trim()

    let targetPos: number | null = null

    doc.descendants((node: typeof doc, pos: number) => {
      if (targetPos !== null) return false

      if (node.type.name === 'heading') {
        const nodeText = node.textContent.toLowerCase().trim()
        if (nodeText === searchLower || nodeText.includes(searchLower)) {
          targetPos = pos
          return false
        }
      }
      return true
    })

    if (targetPos !== null) {
      editor.commands.setTextSelection(targetPos + 1)
      editor.commands.focus()

      const editorElement = editor.view.dom
      const coords = editor.view.coordsAtPos(targetPos)
      const editorRect = editorElement.getBoundingClientRect()
      const scrollContainer = editorElement.closest('.vmd-editor-content') || editorElement.parentElement

      if (scrollContainer && coords) {
        const scrollTop = scrollContainer.scrollTop
        const relativeTop = coords.top - editorRect.top + scrollTop
        scrollContainer.scrollTop = relativeTop - 20
      }
    }
  }
}

window.MDEditorTiptap = MDEditorTiptap
window.MDEditor = MDEditorTiptap

window.openMDEditorTiptap = async function (
  filePath: string,
  container: HTMLElement,
  content: string
): Promise<MDEditorTiptap> {
  const editor = new MDEditorTiptap()
  await editor.init(filePath, container, content)
  return editor
}

window.openMDEditor = window.openMDEditorTiptap

export { MDEditorTiptap }
export default MDEditorTiptap
