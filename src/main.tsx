import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { installWorkbenchApi } from './features/workbench/workbenchApi'
import './styles/index.css'

installWorkbenchApi()

const container = document.getElementById('root')

if (!container) {
  throw new Error('缺少 #root 挂载节点')
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
