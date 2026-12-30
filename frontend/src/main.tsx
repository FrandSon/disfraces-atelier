import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './style.css';
import {registerPwa} from './pwa';
const element=document.getElementById('root');
if (!element) throw new Error('Missing application root');
void registerPwa().catch(()=>{});
createRoot(element).render(<React.StrictMode><App/></React.StrictMode>);
