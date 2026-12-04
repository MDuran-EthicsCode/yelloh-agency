import { useEffect, useRef, useState } from 'react'
import { request } from './api.js'
import project from './project.json'

const fields = project.fields
const endpoint = '/api/' + project.entity_name
const entity = project.entity_name.replaceAll('_', ' ')
const pageSize = 10
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const label = name => name.replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase())

function display(field, value) {
  if (value == null) return '—'
  if (field.type === 'boolean') return value ? 'Yes' : 'No'
  const date = field.type === 'date' ? new Date(value + 'T00:00:00') : new Date(value)
  if (field.type === 'date') return dateFormat.format(date)
  if (field.type === 'datetime') return dateTimeFormat.format(date)
  return String(value)
}

function inputValue(field, value) {
  if (value == null) return ''
  if (field.type !== 'datetime') return String(value)
  const date = new Date(value)
  const localTime = date.getTime() - date.getTimezoneOffset() * 60_000
  return new Date(localTime).toISOString().slice(0, 23)
}

function validate(field, value, input) {
  if (input.validity.badInput) return 'Enter a complete, valid date or time.'
  if (!value) return field.required ? 'This field is required.' : ''
  if (field.type === 'integer' && (!/^[+-]?\d+$/.test(value) || Number(value) < -2147483648 || Number(value) > 2147483647)) {
    return 'Enter a whole number from −2,147,483,648 to 2,147,483,647.'
  }
  if (field.type === 'decimal') {
    const parts = /^[-+]?(\d*)(?:\.(\d*))?$/.exec(value)
    if (!parts || !(parts[1] || parts[2]) || parts[1].replace(/^0+/, '').length > 14 ||
        (parts[2] || '').replace(/0+$/, '').length > 4) {
      return 'Enter a decimal with up to 14 digits before the point and 4 after it.'
    }
  }
  return ''
}

function payloadValue(field, value, original) {
  if (!value) return null
  if (field.type === 'integer') return Number(value)
  if (field.type === 'boolean') return value === 'true'
  if (field.type === 'datetime') {
    // Keep the original offset and precision when this field was left unchanged.
    return value === inputValue(field, original) ? original : new Date(value).toISOString()
  }
  return value
}

function Field({ field, value, error, onChange }) {
  const id = 'field-' + field.name
  const shared = {
    id, name: field.name, value, required: field.required,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? id + '-error' : undefined,
    onChange: event => onChange(field.name, event.target.value),
  }
  const type = { date: 'date', datetime: 'datetime-local' }[field.type] || 'text'
  return <div className="field">
    <label htmlFor={id}>{label(field.name)}{field.required && <span aria-hidden="true"> *</span>}</label>
    {field.type === 'boolean'
      ? <select {...shared}>
          <option value="">{field.required ? 'Select an option' : 'Not set'}</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      : <input {...shared} type={type} step={field.type === 'datetime' ? 'any' : undefined}
          maxLength={field.type === 'text' ? 255 : undefined}
          inputMode={{ integer: 'numeric', decimal: 'decimal' }[field.type]} />}
    {error && <p className="field-error" id={id + '-error'}>{error}</p>}
  </div>
}

function rowName(row) {
  const firstField = fields[0]
  const value = row[firstField.name]
  return value == null ? '#' + row.id : display(firstField, value)
}

function RowActions({ row, onAction }) {
  return <div className="row-actions">
    <button className="button quiet" aria-label={'Edit ' + rowName(row)} onClick={() => onAction('edit', row)}>Edit</button>
    <button className="button quiet remove" aria-label={'Delete ' + rowName(row)} onClick={() => onAction('delete', row)}>Delete</button>
  </div>
}

function RecordList({ rows, onAction }) {
  return <>
    <div className="table-scroll" role="region" aria-label={label(entity) + ' table'} tabIndex={0}>
      <table>
        <thead><tr>
          {fields.map(field => <th scope="col" key={field.name}>{label(field.name)}</th>)}
          <th scope="col" className="actions-heading">Actions</th>
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}>
          {fields.map(field => <td key={field.name}>{display(field, row[field.name])}</td>)}
          <td><RowActions row={row} onAction={onAction} /></td>
        </tr>)}</tbody>
      </table>
    </div>
    <ul className="record-cards">
      {rows.map(row => <li key={row.id}>
        <h2>{rowName(row)}</h2>
        <dl>{fields.slice(1).map(field => <div key={field.name}>
          <dt>{label(field.name)}</dt><dd>{display(field, row[field.name])}</dd>
        </div>)}</dl>
        <RowActions row={row} onAction={onAction} />
      </li>)}
    </ul>
  </>
}

function RecordDialog({ action, onClose, onSaved }) {
  const dialog = useRef(null)
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(field => [
    field.name, inputValue(field, action.row?.[field.name]),
  ])))
  const [issues, setIssues] = useState(new Map())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isDelete = action.type === 'delete'
  const title = { create: 'New', edit: 'Edit', delete: 'Delete' }[action.type] + ' ' + entity

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  function change(name, value) {
    setValues(previous => ({ ...previous, [name]: value }))
    setIssues(previous => {
      const next = new Map(previous)
      next.delete(name)
      return next
    })
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    const form = event.currentTarget
    const next = new Map()
    if (!isDelete) {
      for (const field of fields) {
        const message = validate(field, values[field.name].trim(), form.elements.namedItem(field.name))
        if (message) next.set(field.name, message)
      }
    }
    setIssues(next)
    if (next.size) {
      form.elements.namedItem(next.keys().next().value)?.focus()
      return
    }
    setBusy(true)
    try {
      const method = { create: 'POST', edit: 'PUT', delete: 'DELETE' }[action.type]
      const path = action.row ? endpoint + '/' + action.row.id : endpoint
      const options = { method }
      if (!isDelete) {
        const data = Object.fromEntries(fields.map(field => [
          field.name, payloadValue(field, values[field.name].trim(), action.row?.[field.name]),
        ]))
        options.body = JSON.stringify(data)
      }
      const record = await request(path, options)
      onSaved(action, record)
    } catch (failure) {
      const messages = []
      for (const item of failure.validationIssues || []) {
        const name = item?.loc?.[0] === 'body' && item.loc[1]
        const message = typeof item?.msg === 'string' ? item.msg : failure.message
        if (name && fields.some(field => field.name === name) && !isDelete) {
          if (!next.has(name)) next.set(name, message)
        } else {
          messages.push(message)
        }
      }
      setIssues(new Map(next))
      setError(messages.join(' ') || (next.size ? 'Check the highlighted fields.' : failure.message))
    } finally {
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="record-dialog" aria-labelledby="dialog-title" onCancel={event => {
    event.preventDefault()
    if (!busy) onClose()
  }}>
    <form noValidate onSubmit={submit}>
      <div className="dialog-heading"><h2 id="dialog-title">{title}</h2></div>
      <div className="dialog-body">
        {isDelete
          ? <p><strong>{rowName(action.row)}</strong> will be permanently deleted.</p>
          : <fieldset className="form-grid" disabled={busy}>
              {fields.map(field => <Field key={field.name} field={field}
                value={values[field.name]} error={issues.get(field.name)} onChange={change} />)}
            </fieldset>}
        {error && <p className="message error" role="alert">{error}</p>}
        {issues.size > 0 && !error && <p className="field-error" role="alert">Check the highlighted fields.</p>}
      </div>
      <div className="dialog-actions">
        <button className="button secondary" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className={'button ' + (isDelete ? 'danger' : 'primary')} type="submit" disabled={busy}>
          {busy ? (isDelete ? 'Deleting…' : 'Saving…') : isDelete ? 'Delete ' + entity : 'Save ' + entity}
        </button>
      </div>
    </form>
  </dialog>
}

function searchable(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
}

export default function App() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [action, setAction] = useState(null)
  const [notice, setNotice] = useState('')
  const newButton = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    request(endpoint, { signal: controller.signal }).then(records => {
      if (!controller.signal.aborted) setRows(records.sort((a, b) => b.id - a.id))
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [reload])

  const term = searchable(query.trim())
  const matching = term ? rows.filter(row => fields.some(field => row[field.name] != null && (
    searchable(display(field, row[field.name])).includes(term) ||
    searchable(String(row[field.name])).includes(term)
  ))) : rows
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const start = currentPage * pageSize
  const visible = matching.slice(start, start + pageSize)

  function open(type, row) {
    setNotice('')
    setAction({ type, row })
  }

  function saved(change, record) {
    if (change.type === 'create') {
      setRows(previous => [record, ...previous])
      setQuery('')
      setPage(0)
    } else {
      setRows(previous => change.type === 'edit'
        ? previous.map(row => row.id === record.id ? record : row)
        : previous.filter(row => row.id !== change.row.id))
      setPage(currentPage)
    }
    setNotice(label(entity) + ' ' + { create: 'created', edit: 'updated', delete: 'deleted' }[change.type] + '.')
    setAction(null)
    if (change.type !== 'create') requestAnimationFrame(() => newButton.current?.focus())
  }

  return <>
    <div className="page-heading">
      <div>
        <h1>{label(entity)} records</h1>
        {project.description && <p>{project.description}</p>}
      </div>
      <button ref={newButton} className="button primary new-button" disabled={loading || Boolean(loadError)} onClick={() => open('create')}>
        <span aria-hidden="true">+</span> New {entity}
      </button>
    </div>
    <section className="records" aria-label={label(entity) + ' list'}>
      <div className="list-toolbar">
        <div className="search">
          <label className="sr-only" htmlFor="record-search">Search records</label>
          <input id="record-search" type="search" placeholder="Search records…" value={query} disabled={loading || Boolean(loadError)}
            onChange={event => { setQuery(event.target.value); setPage(0) }} />
        </div>
        {!loading && !loadError && <span className="record-count" role="status">
          {term ? matching.length + ' of ' : ''}{rows.length} {rows.length === 1 ? 'record' : 'records'}
        </span>}
      </div>
      {notice && <p className="message success list-message" role="status">{notice}</p>}
      {loading && <p className="list-state" role="status">Loading records…</p>}
      {loadError && <div className="list-state"><p role="alert">{loadError}</p>
        <button className="button secondary" onClick={() => {
          setLoadError('')
          setLoading(true)
          setReload(previous => previous + 1)
        }}>Try again</button>
      </div>}
      {!loading && !loadError && (visible.length
        ? <RecordList rows={visible} onAction={open} />
        : <div className="list-state">
            <h2>{term ? 'No matching records' : 'No records yet'}</h2>
            <p>{term ? 'Try a different search.' : 'Use the New button to add your first record.'}</p>
            {term && <button className="button secondary" onClick={() => { setQuery(''); setPage(0) }}>Clear search</button>}
          </div>)}
      {pageCount > 1 && <nav className="pagination" aria-label="Record pages">
        <span>{start + 1}–{start + visible.length} of {matching.length}</span>
        <div>
          <button className="button secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
          <button className="button secondary" disabled={currentPage + 1 === pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
        </div>
      </nav>}
    </section>
    {action && <RecordDialog action={action} onClose={() => setAction(null)} onSaved={saved} />}
  </>
}
