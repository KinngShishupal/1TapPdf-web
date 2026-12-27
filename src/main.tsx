import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource/dancing-script/600.css'
import '@fontsource/homemade-apple/400.css'
import './styles.css'
import App from './App'
import { Guard } from './components/Guard'

createRoot(document.getElementById('root')!).render(<StrictMode><Guard><App /></Guard></StrictMode>)
