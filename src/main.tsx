import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/dancing-script/600.css'
import '@fontsource/homemade-apple/400.css'
import './styles.css'
import { IconContext } from 'react-icons'
import App from './App'
import { Guard } from './components/Guard'

createRoot(document.getElementById('root')!).render(<StrictMode><IconContext.Provider value={{ className: 'ion' }}><Guard><App /></Guard></IconContext.Provider></StrictMode>)
