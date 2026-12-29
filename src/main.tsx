import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { hydrateEndpoints } from './store/endpointStore'
import './styles/index.css'

const container = document.getElementById('root')

if (!container) {
  throw new Error('缺少 #root 挂载节点')
}

void hydrateEndpoints().finally(() => {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
