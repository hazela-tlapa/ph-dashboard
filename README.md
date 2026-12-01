# Dashboard de pH (React)

Interfaz de monitoreo del sistema de control de pH. Consume el backend FastAPI
(`ph-backend`) por HTTP y WebSocket.

## Desarrollo local

```powershell
npm.cmd install
npm.cmd start
```

Abre `http://localhost:3000`. Las variables de `.env.development` apuntan a
`http://localhost:8000`.

## Producción (Netlify)

```powershell
npm.cmd run build
```

`netlify.toml` define el build y la carpeta `build`. `.env.production` apunta al backend en
Render:

```
REACT_APP_API_URL=https://ph-backend-hya9.onrender.com
REACT_APP_WS_URL=wss://ph-backend-hya9.onrender.com/ws
```

## Funcionalidad

- pH actual con indicador circular y estado del sensor.
- Estado del ciclo, motivo, pulsos, bomba, módulos y modo simulación.
- Gráfica de historial con línea de objetivo.
- Slider de objetivo (envío con retardo para no saturar la API).
- Botones INICIAR / PARAR habilitados solo si el dispositivo está en línea.
- Panel de eventos y reconexión automática del WebSocket.

Ver el [README principal](../README.md) para la puesta en marcha completa.
