import { openDialog } from '../../core/house-dialog'

export const COMPONENT_PROP_DEFS = {
  Warning: [],
  Info: [],
  Tip: [],
  Note: [],
  Check: [],
  Danger: [],
  Accordion: [
    { key: 'title', label: 'Title', type: 'text', required: true },
    { key: 'icon', label: 'Icon', type: 'text', placeholder: 'e.g., "star"' },
    { key: 'defaultOpen', label: 'Default Open', type: 'checkbox' },
  ],
  AccordionGroup: [],
  Tabs: [],
  Tab: [
    { key: 'title', label: 'Tab Title', type: 'text', required: true },
  ],
  Card: [
    { key: 'title', label: 'Title', type: 'text', required: true },
    { key: 'href', label: 'Link URL', type: 'text', placeholder: '/docs/path' },
    { key: 'icon', label: 'Icon', type: 'text', placeholder: 'e.g., "link"' },
  ],
  CardGroup: [
    { key: 'cols', label: 'Columns', type: 'select', options: ['1', '2', '3', '4'] },
  ],
  CodeGroup: [],
  Frame: [
    { key: 'caption', label: 'Caption', type: 'text' },
  ],
  Steps: [],
  Step: [
    { key: 'title', label: 'Step Title', type: 'text', required: true },
    { key: 'icon', label: 'Icon', type: 'text' },
  ],
  ParamField: [
    { key: 'path', label: 'Path Param', type: 'text', placeholder: 'user_id' },
    { key: 'query', label: 'Query Param', type: 'text', placeholder: 'page' },
    { key: 'body', label: 'Body Param', type: 'text', placeholder: 'email' },
    { key: 'header', label: 'Header Param', type: 'text', placeholder: 'Authorization' },
    { key: 'type', label: 'Type', type: 'text', placeholder: 'string' },
    { key: 'required', label: 'Required', type: 'checkbox' },
    { key: 'default', label: 'Default Value', type: 'text' },
  ],
  ResponseField: [
    { key: 'name', label: 'Field Name', type: 'text', required: true },
    { key: 'type', label: 'Type', type: 'text', placeholder: 'string' },
  ],
  Panel: [],
  Banner: [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'icon', label: 'Icon', type: 'text', placeholder: 'e.g., "bell"' },
    { key: 'iconStyle', label: 'Icon Style', type: 'select', options: ['regular', 'solid', 'light', 'duotone'] },
  ],
  Badge: [
    { key: 'color', label: 'Color', type: 'select', options: ['default', 'green', 'red', 'yellow', 'blue', 'purple', 'orange', 'pink', 'cyan'] },
  ],
  Update: [
    { key: 'date', label: 'Date', type: 'text', placeholder: '2026-02-05' },
    { key: 'label', label: 'Label', type: 'text', placeholder: 'New Feature' },
  ],
  Tooltip: [
    { key: 'tip', label: 'Tooltip Text', type: 'text', required: true },
  ],
  Expandable: [
    { key: 'title', label: 'Title', type: 'text', required: true },
    { key: 'defaultOpen', label: 'Default Open', type: 'checkbox' },
  ],
  View: [
    { key: 'mode', label: 'View Mode', type: 'select', options: ['default', 'compact', 'wide'] },
  ],
  Tiles: [
    { key: 'cols', label: 'Columns', type: 'select', options: ['1', '2', '3', '4'] },
  ],
  Tile: [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'icon', label: 'Icon', type: 'text', placeholder: 'e.g., "rocket"' },
    { key: 'href', label: 'Link URL', type: 'text', placeholder: '/docs/path' },
  ],
  Mermaid: [],
  Color: [
    { key: 'hex', label: 'Hex Color', type: 'text', required: true, placeholder: '#3B82F6' },
  ],
}

let serial = 0

function group(words, control) {
  serial += 1
  const field = document.createElement('div')
  field.className = 'dialog__form-group'
  const label = document.createElement('label')
  label.className = 'dialog__label'
  label.textContent = words
  field.append(label)
  if (control.tagName === 'INPUT' && control.type === 'checkbox') {
    const row = document.createElement('label')
    row.className = 'dialog__choice'
    const said = document.createElement('span')
    said.textContent = 'Enabled'
    row.append(control, said)
    label.id = `mintlify-form-label-${serial}`
    control.setAttribute('aria-labelledby', label.id)
    field.append(row)
  } else {
    control.id = `mintlify-form-field-${serial}`
    label.htmlFor = control.id
    if (control.tagName === 'TEXTAREA') control.classList.add('dialog__textarea', 'ui-field', 'ui-field--multiline')
    else control.classList.add('dialog__input', 'ui-field')
    field.append(control)
  }
  return field
}

export function openMintlifyForm({ name, props, content, text, onSave }) {
  const propDefs = COMPONENT_PROP_DEFS[name] || []
  const inputRefs = {}

  const form = document.createElement('div')
  form.className = 'dialog__form mintlify-form'

  propDefs.forEach(propDef => {
    const words = propDef.label + (propDef.required ? ' *' : '')
    let control
    if (propDef.type === 'checkbox') {
      control = document.createElement('input')
      control.type = 'checkbox'
      control.checked = props[propDef.key] === 'true' || props[propDef.key] === true
    } else if (propDef.type === 'select') {
      control = document.createElement('select')
      propDef.options.forEach(opt => {
        const option = document.createElement('option')
        option.value = opt
        option.textContent = opt
        if (props[propDef.key] === opt) option.selected = true
        control.appendChild(option)
      })
    } else {
      control = document.createElement('input')
      control.type = 'text'
      control.value = props[propDef.key] || ''
      control.placeholder = propDef.placeholder || ''
    }
    inputRefs[propDef.key] = control
    form.appendChild(group(words, control))
  })

  const contentTextarea = document.createElement('textarea')
  contentTextarea.value = content
  contentTextarea.classList.add('mintlify-form__code')
  form.appendChild(group('Content', contentTextarea))

  const rawToggle = document.createElement('button')
  rawToggle.type = 'button'
  rawToggle.className = 'dialog__btn dialog__btn--sm dialog__btn--secondary ui-button ui-button--small mintlify-form__raw-toggle'
  rawToggle.textContent = 'Edit raw MDX'
  rawToggle.setAttribute('aria-expanded', 'false')

  let showRaw = false
  const rawTextarea = document.createElement('textarea')
  rawTextarea.value = text
  rawTextarea.className = 'dialog__textarea ui-field ui-field--multiline mintlify-form__code mintlify-form__raw'
  rawTextarea.setAttribute('aria-label', 'Raw MDX')
  rawTextarea.hidden = true

  const buildMdxFromForm = () => {
    const newProps = {}
    propDefs.forEach(propDef => {
      const input = inputRefs[propDef.key]
      if (propDef.type === 'checkbox') {
        if (input.checked) newProps[propDef.key] = 'true'
      } else {
        const val = input.value.trim()
        if (val) newProps[propDef.key] = val
      }
    })

    let propsStr = ''
    Object.entries(newProps).forEach(([key, val]) => {
      if (val === 'true' || val === 'false') {
        propsStr += ` ${key}={${val}}`
      } else {
        propsStr += ` ${key}="${val}"`
      }
    })

    const newContent = contentTextarea.value

    if (!newContent.trim()) {
      return `<${name}${propsStr} />`
    }

    return `<${name}${propsStr}>\n${newContent}\n</${name}>`
  }

  rawToggle.onclick = () => {
    showRaw = !showRaw
    rawTextarea.hidden = !showRaw
    rawToggle.textContent = showRaw ? 'Hide raw MDX' : 'Edit raw MDX'
    rawToggle.setAttribute('aria-expanded', String(showRaw))
    if (showRaw) {
      rawTextarea.value = buildMdxFromForm()
    }
  }

  const rawGroup = document.createElement('div')
  rawGroup.className = 'mintlify-form__raw-group'
  rawGroup.append(rawToggle, rawTextarea)
  form.appendChild(rawGroup)

  const save = () => {
    const newText = showRaw ? rawTextarea.value : buildMdxFromForm()
    onSave(newText)
    dialog.close()
  }

  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) {
      e.preventDefault()
      save()
    }
  })

  const dialog = openDialog({
    title: `<${name}>`,
    subtitle: 'Esc cancels · ⌘↵ saves',
    size: 'lg',
    content: form,
    actions: [
      { label: 'Cancel', run: () => dialog.close() },
      { label: 'Save', tone: 'primary', run: save },
    ],
    onDismiss: () => dialog.close(),
  })
  return dialog
}
