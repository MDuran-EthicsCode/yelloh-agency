import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import project from './project.json'
import './index.css'

document.title = project.name

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <header className="site-header">
      <div className="page-width"><a className="brand" href="./">{project.name}</a></div>
    </header>
    <main className="page-width main-content"><App /></main>
  </React.StrictMode>,
)
