// Preload de la interfaz del navegador (nexus://chrome).
import { exposeApi } from './api';

if (location.protocol === 'nexus:') exposeApi();
