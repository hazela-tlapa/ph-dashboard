import React, { useState, useEffect, useRef } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { CircularProgressbar, buildStyles } from 'react-circular-progressbar';
import 'react-circular-progressbar/dist/styles.css';
import { Power, Activity, Droplets, SlidersHorizontal, Download } from 'lucide-react';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';
const WS_URL  = process.env.REACT_APP_WS_URL  || 'ws://localhost:8000/ws';

function App() {
  const [state, setState] = useState({
    ph: 7.0, adc: 0, voltaje: 0, bomba_on: false,
    dosificando: false, estado: 'IDLE', umbral: 6.0, color_rgb: [0,255,0]
  });
  const [history, setHistory] = useState([]);
  const ws = useRef(null);

  useEffect(() => {
    ws.current = new WebSocket(WS_URL);
    
    ws.current.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      const cleanData = {
        ...data,
        ph: data.ph || 0,
        umbral: data.umbral || 0,
        voltaje: data.voltaje || 0,
        adc: data.adc || 0,
      };

      setState(cleanData);
      setHistory(prev => [...prev.slice(-59), { 
        time: new Date().toLocaleTimeString(), 
        ph: cleanData.ph, 
        umbral: cleanData.umbral 
      }]);
    };

    fetch(`${API_URL}/api/history`)
      .then(res => res.json())
      .then(data => {
        const formatted = data.map(d => ({ 
          time: new Date(d.ts).toLocaleTimeString(), 
          ph: d.ph || 0, 
          umbral: d.umbral || 0 
        }));
        setHistory(formatted);
      })
      .catch(err => console.error("Error cargando historial:", err));

    return () => {
      if (ws.current) ws.current.close();
    };
  }, []);

  const sendCommand = async (tipo, valor = null) => {
    try {
      const res = await fetch(`${API_URL}/api/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo, valor })
      });

      if (!res.ok) {
        let detalle = `Error ${res.status}`;
        try {
          const data = await res.json();
          detalle = data.detail || detalle;
        } catch (e) {
          // La respuesta no traía JSON
        }
        console.error(`Comando "${tipo}" rechazado:`, detalle);
        alert(`No se pudo enviar el comando: ${detalle}`);
      }
    } catch (err) {
      console.error('Error de red al enviar el comando:', err);
      alert('No se pudo conectar con el servidor.');
    }
  };

  const descargarCSV = () => {
    if (history.length === 0) return alert("No hay datos para descargar aún.");

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Hora,pH,Umbral\n";

    history.forEach((row) => {
      csvContent += `${row.time},${row.ph},${row.umbral}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `historial_ph_${new Date().toLocaleDateString()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const safeColor = state.color_rgb && state.color_rgb.length === 3 ? state.color_rgb : [0, 255, 0];
  const phColor = `rgb(${safeColor.join(',')})`;

  return (
    <div style={{ padding: '20px', fontFamily: 'Arial, sans-serif', backgroundColor: '#f4f7f6', minHeight: '100vh' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1 style={{ margin: 0, color: '#333' }}>XIDE IoT - Control de pH</h1>
        <span style={{ padding: '5px 15px', backgroundColor: state.estado === 'IDLE' ? '#e0e0e0' : '#ffe0b2', borderRadius: '20px', fontSize: '14px', fontWeight: 'bold' }}>
          Estado: {state.estado}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 3fr', gap: '20px' }}>
        
        {/* COLUMNA IZQUIERDA */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '15px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
            <h3 style={{ margin: '0 0 15px 0', display: 'flex', alignItems: 'center', gap: '8px' }}><Droplets size={20}/> pH Actual</h3>
            <div style={{ width: '150px', margin: '0 auto' }}>
              <CircularProgressbar 
                value={state.ph} 
                maxValue={14} 
                text={`${(state.ph || 0).toFixed(2)}`} 
                styles={buildStyles({ 
                  textSize: '24px', 
                  pathColor: phColor,
                  textColor: phColor
                })} 
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px', fontSize: '12px', color: '#666' }}>
              <span>0 (Ácido)</span>
              <span>14 (Alcalino)</span>
            </div>
          </div>

          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '15px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
            <h3 style={{ margin: '0 0 15px 0', display: 'flex', alignItems: 'center', gap: '8px' }}><SlidersHorizontal size={20}/> Umbral de Apagado</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <input 
                type="range" min="4.5" max="7.0" step="0.1" 
                value={state.umbral || 6.0} 
                onChange={(e) => setState({...state, umbral: parseFloat(e.target.value)})}
                onMouseUp={(e) => sendCommand('umbral', parseFloat(e.target.value))}
                onTouchEnd={(e) => sendCommand('umbral', parseFloat(e.target.value))}
                style={{ flex: 1 }}
              />
              <span style={{ fontWeight: 'bold', fontSize: '18px', color: '#007bff' }}>{(state.umbral || 0).toFixed(1)}</span>
            </div>
            <p style={{ fontSize: '12px', color: '#888', marginTop: '10px' }}>La bomba se detendrá al alcanzar este pH.</p>
          </div>

          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '15px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
            <h3 style={{ margin: '0 0 15px 0', display: 'flex', alignItems: 'center', gap: '8px' }}><Power size={20}/> Control Manual</h3>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => sendCommand('iniciar')} style={{ flex: 1, padding: '10px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>ACTIVAR</button>
              <button onClick={() => sendCommand('parar')} style={{ flex: 1, padding: '10px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>PARAR</button>
            </div>
          </div>

        </div>

        {/* COLUMNA DERECHA */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '15px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)', flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Activity size={20}/> Historial de pH
              </h3>
              <button 
                onClick={descargarCSV}
                style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '8px 15px', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' }}
              >
                <Download size={16} /> Descargar CSV
              </button>
            </div>

            <div style={{ height: '300px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="time" tick={{fontSize: 12}} />
                  <YAxis domain={[0, 14]} tick={{fontSize: 12}} />
                  <Tooltip />
                  <Line type="monotone" dataKey="ph" stroke={phColor} strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="umbral" stroke="#ff7300" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '20px' }}>
            <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '15px', textAlign: 'center', boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
              <p style={{ margin: '0 0 5px 0', color: '#666', fontSize: '14px' }}>Voltaje</p>
              <h2 style={{ margin: 0, color: '#333' }}>{(state.voltaje || 0).toFixed(2)} V</h2>
            </div>
            <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '15px', textAlign: 'center', boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
              <p style={{ margin: '0 0 5px 0', color: '#666', fontSize: '14px' }}>ADC</p>
              <h2 style={{ margin: 0, color: '#333' }}>{state.adc || 0}</h2>
            </div>
            <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '15px', textAlign: 'center', borderBottom: `5px solid ${state.bomba_on ? '#28a745' : '#dc3545'}`, boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
              <p style={{ margin: '0 0 5px 0', color: '#666', fontSize: '14px' }}>Bomba</p>
              <h2 style={{ margin: 0, color: state.bomba_on ? '#28a745' : '#dc3545' }}>{state.bomba_on ? 'ON' : 'OFF'}</h2>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}

export default App;