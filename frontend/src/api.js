const base = (import.meta.env.VITE_API_URL || 'http://localhost:8010').replace(/\/$/, '')

export async function request(path, options = {}) {
  let response
  try {
    response = await fetch(`${base}${path}`, {
      ...options, headers: { 'Content-Type': 'application/json', ...options.headers },
    })
  } catch {
    throw new Error('Could not reach the API. Check that the backend is running.')
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    const detail = body?.detail
    const message = typeof detail === 'string' ? detail : 'The request could not be completed.'
    const error = new Error(message)
    if (Array.isArray(detail)) error.validationIssues = detail
    throw error
  }

  return response.status === 204 ? null : response.json()
}
