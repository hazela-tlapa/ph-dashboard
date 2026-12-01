import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine,
} from 'recharts';
import { CircularProgressbar, buildStyles } from 'react-circular-progressbar';
import 'react-circular-progressbar/dist/styles.css';
import {
  Activity, AlertTriangle, CheckCircle2, Cpu, Droplets, FlaskConical, Power,
  Radio, RefreshCw, Server, SlidersHorizontal, Timer, Wifi, WifiOff,
} from 'lucide-react';
import './App.css';

const API_URL = (process.env.REACT_APP_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const WS_URL = process.env.REACT_APP_WS_URL || `${API_URL.replace(/^http/, 'ws')}/ws`;

const ESTADOS = {
  IDLE: { label: 'Reposo', color: '#64748b' },
  MEZCLANDO: { label: 'Mezclando', color: '#0ea5e9' },
  DOSIFICANDO: { label: 'Dosificando', color: '#f59e0b' },
  TERMINADO: { label: 'Terminado', color: '#16a34a' },
  FALLA: { label: 'Falla', color: '#dc2626' },
  PULSO_BANCO: { label: 'Pulso de banco', color: '#8b5cf6' },
  SIN_DATOS: { label: 'Sin datos', color: '#94a3b8' },
};

const EMPTY_STATE = {
  ph: null, adc: 0, voltaje: 0, ruido: false, bomba_on: false, dosificando: false,
  estado: 'SIN_DATOS', umbral: 6.0, motivo: 'Esperando datos del dispositivo',
  modulos: '-', pulsos: 0, sensor_valido: false, simulacion: false, rssi: null,
  uptime: null, color_rgb: [148, 163, 184], online: false, edad_dato: null,
};

const hora = (ts) => {
  if (!ts) return '--';
  return new Date(ts).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const uptime = (s) => {
  if (s === null || s === undefined) return '--';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
};

async function api(path, options) {
  const res = await fetch(`${API_URL}${path}`, options);
  if (!res.ok) {
    let detail = `Error ${res.status}`;
    try {
      const body = await res.json();
      if (body && body.detail) detail = body.detail;
    } catch (e) { /* respuesta sin JSON */ }
    throw new Error(detail);
  }
  return res.json();
}

function App() {
  const [state, setState] = useState(EMPTY_STATE);
  const [history, setHistory] = useState([]);
  const [events, setEvents] = useState([]);
  const [connected, setConnected] = useState(false);
  const [toast, setToast] = useState(null);
  const [umbral, setUmbral] = useState(6.0);
  const [refreshing, setRefreshing] = useState(false);
  const [tick, setTick] = useState(Date.now());

  const wsRef = useRef(null);
  const lastTs = useRef(0);
  const lastMsg = useRef(Date.now());
  const editing = useRef(false);
  const umbralTimer = useRef(null);
  const toastTimer = useRef(null);
  const alive = useRef(true);

  const showToast = useCallback((text, error = false) => {
    setToast({ text, error });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const data = await api('/api/history?limit=300');
      if (!alive.current) return;
      setHistory(data.map((p) => ({ time: hora(p.ts), ph: p.ph, umbral: p.umbral })));
      if (data.length) lastTs.current = data[data.length - 1].ts;
    } catch (e) { /* se reintenta al reconectar */ }
  }, []);

  const loadEvents = useCallback(async () => {
    try {
      const data = await api('/api/events?limit=20');
      if (alive.current) setEvents(data);
    } catch (e) { /* se reintenta al reconectar */ }
  }, []);

  const loadState = useCallback(async () => {
    try {
      const data = await api('/api/state');
      if (alive.current) {
        lastMsg.current = Date.now();
        setState((prev) => ({ ...prev, ...data }));
      }
    } catch (e) { /* sin backend */ }
  }, []);

  // WebSocket con reconexion automatica.
  useEffect(() => {
    alive.current = true;
    let retry = null;

    loadState();
    loadHistory();
    loadEvents();

    const connect = () => {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!alive.current) return;
        setConnected(true);
        loadHistory();
        loadEvents();
      };

      ws.onmessage = (ev) => {
        let data;
        try { data = JSON.parse(ev.data); } catch (e) { return; }
        lastMsg.current = Date.now();
        setState((prev) => ({ ...prev, ...data }));
        if (data.ts && data.ts !== lastTs.current && data.ph !== null && data.ph !== undefined) {
          lastTs.current = data.ts;
          setHistory((prev) => {
            const last = prev[prev.length - 1];
            const cambio = !last || last.ph === null || last.ph === undefined
              || Math.abs(last.ph - data.ph) >= 0.01 || last.umbral !== data.umbral;
            return cambio
              ? [...prev, { time: hora(data.ts), ph: data.ph, umbral: data.umbral }].slice(-300)
              : prev;
          });
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (alive.current) retry = setTimeout(connect, 3000);
      };
      ws.onerror = () => { try { ws.close(); } catch (e) { /* ignorar */ } };
    };

    connect();
    const eventsTimer = setInterval(loadEvents, 15000);
    const historyTimer = setInterval(loadHistory, 30000);

    return () => {
      alive.current = false;
      clearTimeout(retry);
      clearInterval(eventsTimer);
      clearInterval(historyTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [loadEvents, loadHistory, loadState]);

  // Reloj local: si el dispositivo deja de enviar, el dashboard lo nota solo.
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 2000);
    return () => clearInterval(timer);
  }, []);

  // Mantiene el slider sincronizado salvo que el usuario lo este moviendo.
  useEffect(() => {
    if (!editing.current && state.umbral !== null && state.umbral !== undefined) {
      setUmbral(state.umbral);
    }
  }, [state.umbral]);

  const sendCommand = async (tipo, valor = null) => {
    try {
      await api('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo, valor }),
      });
      showToast(tipo === 'umbral' ? `Objetivo enviado: ${valor.toFixed(1)}` : 'Comando enviado');
    } catch (e) {
      showToast(e.message, true);
    }
  };

  const onUmbralChange = (value) => {
    setUmbral(value);
    editing.current = true;
    clearTimeout(umbralTimer.current);
    umbralTimer.current = setTimeout(() => {
      editing.current = false;
      sendCommand('umbral', value);
    }, 700);
  };

  const refrescar = async () => {
    setRefreshing(true);
    await Promise.all([loadState(), loadHistory(), loadEvents()]);
    setTimeout(() => setRefreshing(false), 400);
  };

  const online = Boolean(state.online) && (tick - lastMsg.current < 20000);
  const est = ESTADOS[state.estado] || { label: state.estado || 'Sin datos', color: '#94a3b8' };
  const color = state.color_rgb ? `rgb(${state.color_rgb.join(',')})` : '#16a34a';
  const phTexto = state.ph === null || state.ph === undefined ? '--' : Number(state.ph).toFixed(2);

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1><Droplets size={22} /> Control de pH &middot; Puebla</h1>
          <p className="subtitle">Monitoreo en vivo del sistema de dosificacion</p>
        </div>
        <div className="pills">
          <span className={`pill ${connected ? 'ok' : 'bad'}`}>
            {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
            {connected ? 'Conectado' : 'Sin conexion'}
          </span>
          <span className={`pill ${online ? 'ok' : 'bad'}`}>
            <Radio size={14} />
            {online ? 'Dispositivo en linea' : 'Sin datos del equipo'}
          </span>
          <button className="icon-btn" onClick={refrescar} title="Actualizar datos">
            <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
          </button>
        </div>
      </header>

      {!online && (
        <div className="banner">
          <AlertTriangle size={18} />
          <span>
            {state.uptime !== null && state.uptime !== undefined
              ? `Ultimo dato hace ${state.edad_dato ?? '?'} s.`
              : 'Aun no se ha recibido telemetria del ESP32.'}
            {' '}Revisa WiFi, BACKEND_URL y DEVICE_KEY en el firmware.
          </span>
        </div>
      )}

      <main className="layout">
        <section className="column">
          <div className="card">
            <div className="card-head">
              <h2><Droplets size={18} /> pH actual</h2>
              <span className="muted">Objetivo {Number(state.umbral ?? 0).toFixed(1)}</span>
            </div>
            <div className="ph-wrap">
              <CircularProgressbar
                value={state.ph === null || state.ph === undefined ? 0 : state.ph}
                maxValue={14}
                text={phTexto}
                styles={buildStyles({
                  textSize: '22px', pathColor: color, textColor: color, trailColor: '#e2e8f0',
                })}
              />
            </div>
            <div className="ph-scale"><span>0 acido</span><span>7 neutro</span><span>14 alcalino</span></div>
            <div className={`sensor ${state.sensor_valid ? 'ok' : 'bad'}`}>
              {state.sensor_valid ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              {state.sensor_valid ? 'Sensor valido' : 'Lectura no valida'}
              {state.ruido && <span className="muted"> &middot; lectura inestable</span>}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2><Activity size={18} /> Estado</h2></div>
            <span className="estado" style={{ background: est.color }}>{est.label}</span>
            <p className="motivo">{state.motivo || 'Sin motivo reportado'}</p>
            <div className="mini-grid">
              <div><small>Pulsos</small><b>{state.pulsos ?? 0}</b></div>
              <div><small>Bomba (ultimo dato)</small><b className={state.bomba_on ? 'green' : 'muted-text'}>{state.bomba_on ? 'ON' : 'OFF'}</b></div>
              <div><small>Ultimo pulso</small><b>{state.ultimo_pulso_hace === null || state.ultimo_pulso_hace === undefined ? '--' : `hace ${state.ultimo_pulso_hace}s`}</b></div>
              <div><small>Modo</small><b>{state.simulacion ? 'Simulacion' : 'Real'}</b></div>
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2><SlidersHorizontal size={18} /> Objetivo de pH</h2></div>
            <div className="slider-row">
              <input
                type="range" min="4.5" max="7.0" step="0.1" value={umbral}
                onChange={(e) => onUmbralChange(parseFloat(e.target.value))}
                disabled={!online}
              />
              <b style={{ color: '#2563eb' }}>{Number(umbral).toFixed(1)}</b>
            </div>
            <p className="hint">El valor se envia al dispositivo 0.7 s despues de soltar.</p>
          </div>

          <div className="card">
            <div className="card-head"><h2><Power size={18} /> Control del ciclo</h2></div>
            <div className="btn-row">
              <button
                className="btn green" disabled={!online}
                onClick={() => {
                  if (window.confirm('¿Iniciar un ciclo de dosificacion en el dispositivo?')) sendCommand('iniciar');
                }}
              >INICIAR</button>
              <button className="btn red" disabled={!online} onClick={() => sendCommand('parar')}>PARAR</button>
            </div>
            <p className="hint">El ESP32 aplica sus propias validaciones de seguridad.</p>
          </div>
        </section>

        <section className="column wide">
          <div className="card">
            <div className="card-head">
              <h2><Activity size={18} /> Historial de pH</h2>
              <span className="muted">{history.length} puntos</span>
            </div>
            <div className="chart">
              {history.length < 2 ? (
                <div className="empty">Aun no hay suficientes datos para graficar.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={40} />
                    <YAxis domain={[0, 14]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <ReferenceLine y={state.umbral} stroke="#f97316" strokeDasharray="6 4" />
                    <Line type="monotone" dataKey="ph" stroke={color} strokeWidth={3} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="metrics">
            <div className="metric"><Cpu size={16} /><small>ADC</small><b>{state.adc ?? '--'}</b></div>
            <div className="metric"><FlaskConical size={16} /><small>Voltaje</small><b>{Number(state.voltaje ?? 0).toFixed(2)} V</b></div>
            <div className="metric"><Wifi size={16} /><small>WiFi</small><b>{state.rssi ?? '--'} dBm</b></div>
            <div className="metric"><Timer size={16} /><small>Uptime</small><b>{uptime(state.uptime)}</b></div>
            <div className="metric"><Server size={16} /><small>Modulos</small><b className="small-text">{state.modulos || '-'}</b></div>
            <div className="metric"><Radio size={16} /><small>Ultimo dato</small><b>{state.edad_dato === null || state.edad_dato === undefined ? '--' : `${state.edad_dato} s`}</b></div>
          </div>

          <div className="card">
            <div className="card-head"><h2><AlertTriangle size={18} /> Eventos</h2></div>
            {events.length === 0 ? (
              <p className="hint">Sin eventos registrados.</p>
            ) : (
              <ul className="events">
                {events.map((ev, i) => <li key={`${i}-${ev.slice(0, 24)}`}>{ev}</li>)}
              </ul>
            )}
          </div>
        </section>
      </main>

      {toast && <div className={`toast ${toast.error ? 'bad' : 'ok'}`}>{toast.text}</div>}
    </div>
  );
}

export default App;
