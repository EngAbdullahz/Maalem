import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  MapContainer,
  TileLayer,
  Polyline,
  CircleMarker,
  Tooltip,
  Marker,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// ================== Helpers ==================
const lonLatToLatLng = ([lon, lat]) => [lat, lon];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function positionAt(route, t) {
  const progress = clamp01(t);
  const totalSegments = route.length - 1;
  if (totalSegments <= 0) return route[0];

  const segProgress = progress * totalSegments;
  const segIndex = Math.min(Math.floor(segProgress), totalSegments - 1);
  const frac = segProgress - segIndex;

  const a = route[segIndex];
  const b = route[segIndex + 1];

  return [
    a[0] + (b[0] - a[0]) * frac,
    a[1] + (b[1] - a[1]) * frac,
  ];
}

function splitRoute(route, t) {
  const progress = clamp01(t);
  const n = route.length - 1;
  if (n <= 0) return { traveled: route, remaining: route, current: route[0] };

  if (progress <= 0) return { traveled: [route[0]], remaining: route, current: route[0] };
  if (progress >= 1) {
    return {
      traveled: route,
      remaining: [route[route.length - 1]],
      current: route[route.length - 1],
    };
  }

  const segProgress = progress * n;
  const idx = Math.min(Math.floor(segProgress), n - 1);
  const frac = segProgress - idx;

  const a = route[idx];
  const b = route[idx + 1];
  const cur = [
    a[0] + (b[0] - a[0]) * frac,
    a[1] + (b[1] - a[1]) * frac,
  ];

  const traveled = [...route.slice(0, idx + 1), cur];
  const remaining = [cur, ...route.slice(idx + 1)];
  return { traveled, remaining, current: cur };
}

function dist(p1, p2) {
  return Math.sqrt((p1[0] - p2[0]) ** 2 + (p1[1] - p2[1]) ** 2);
}

// Fit map to route
function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (!points || points.length < 2) return;
    map.fitBounds(points, { padding: [18, 18] });
  }, [map, points]);
  return null;
}

// ✅ Legend control (SMALL + TOP LEFT)
function MapLegend() {
  const map = useMap();

  useEffect(() => {
    const control = L.control({ position: 'topleft' });

    control.onAdd = () => {
      const div = L.DomUtil.create('div', 'leaflet-control legend-box');

      div.innerHTML = `
        <div class="legend-title">دليل</div>

        <div class="legend-row">
          <span class="legend-line" style="background:#ff3333;"></span>
          <span>المتبقي</span>
        </div>

        <div class="legend-row">
          <span class="legend-line" style="background:#00ff88;"></span>
          <span>المقطوع</span>
        </div>

        <div class="legend-row">
          <span class="legend-dot" style="background:#ff9900; border-color:#ff9900;"></span>
          <span>ازدحام</span>
        </div>

        <div class="legend-row">
          <span class="legend-dot" style="background:#00ccff; border-color:#00ccff;"></span>
          <span>معالم</span>
        </div>

        <div class="legend-row">
          <span class="legend-dot" style="background:#111; border-color:#fff;"></span>
          <span>🚑 طوارئ</span>
        </div>
      `;

      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.disableScrollPropagation(div);
      return div;
    };

    control.addTo(map);
    return () => control.remove();
  }, [map]);

  return null;
}

// ================== Demo route ==================
// مسار الطوارئ (داخلياً [lon, lat])
const EMERGENCY_ROUTE = [
  [46.642630, 24.676833],
  [46.645655, 24.676592],
  [46.649815, 24.675021],
  [46.654502, 24.675153],
  [46.664392, 24.675177],
  [46.674636, 24.675027],
];

const MAALIM_SENSORS_DEF = [
  { id: 's1', type: 'مرور', t: 0.12 },
  { id: 's2', type: 'مرور', t: 0.22 },
  { id: 's3', type: 'مسار', t: 0.34 },
  { id: 's4', type: 'مسار', t: 0.46 },
  { id: 's5', type: 'مرور', t: 0.62 },
  { id: 's6', type: 'مسار', t: 0.78 },
];

const TRAFFIC_JAMS_DEF = [
  { id: 'j1', name: 'ازدحام متوسط', tStart: 0.26, tEnd: 0.33, severity: 0.45 },
  { id: 'j2', name: 'ازدحام شديد', tStart: 0.52, tEnd: 0.62, severity: 0.75 },
];

const REAL_DATA = {
  WITHOUT_MAALIM: { avgSpeedKmh: 55, totalTimeMin: 27 },
  WITH_MAALIM: { avgSpeedKmh: 80, totalTimeMin: 15 },
};

const SIMULATION_SPEED = 60;
const DAYS_PER_YEAR = 365;

// ✅ Ambulance icon as DivIcon
function makeAmbulanceDivIcon(color) {
  return L.divIcon({
    className: 'ambulance-divicon',
    html: `
      <div class="ambulance-badge" style="border-color:${color}; box-shadow: 0 0 18px ${color}55;">
        <span class="ambulance-emoji">🚑</span>
      </div>
    `,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

// ================== Leaflet map ==================
function MiniMapLeaflet({ data, isMaalim, sensors, jams }) {
  const routeLatLng = useMemo(() => EMERGENCY_ROUTE.map(lonLatToLatLng), []);
  const { traveled, remaining, current } = useMemo(
    () => splitRoute(EMERGENCY_ROUTE, data.progress),
    [data.progress],
  );

  const traveledLatLng = useMemo(() => traveled.map(lonLatToLatLng), [traveled]);
  const remainingLatLng = useMemo(() => remaining.map(lonLatToLatLng), [remaining]);
  const currentLatLng = current ? lonLatToLatLng(current) : null;

  const showGreen = data.progress > 0.002;
  const showRed = data.progress < 0.999;

  const ambulanceIcon = useMemo(
    () => makeAmbulanceDivIcon(isMaalim ? '#00ff88' : '#ff4444'),
    [isMaalim],
  );

  return (
    <MapContainer
      center={routeLatLng[0]}
      zoom={13}
      style={{ width: '100%', height: '100%', borderRadius: 12 }}
      scrollWheelZoom={false}
      dragging={false}
      doubleClickZoom={false}
      zoomControl={false}
      attributionControl={false}
    >
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <FitBounds points={routeLatLng} />
      <MapLegend />

      {/* Remaining route (RED) */}
      {showRed && (
        <Polyline positions={remainingLatLng} pathOptions={{ color: '#ff3333', weight: 7, opacity: 0.9 }} />
      )}

      {/* Traveled route (GREEN) */}
      {showGreen && (
        <Polyline positions={traveledLatLng} pathOptions={{ color: '#00ff88', weight: 8, opacity: 0.95 }} />
      )}

      {/* Traffic Jams ON the route */}
      {jams.map((jam) => {
        const pos = lonLatToLatLng(jam.position);
        const cleared = data.progress >= jam.tEnd;
        const color = cleared ? '#00ff88' : '#ff9900';

        return (
          <CircleMarker
            key={`jam-${jam.id}`}
            center={pos}
            radius={10}
            pathOptions={{
              color,
              weight: 3,
              fillColor: color,
              fillOpacity: cleared ? 0.55 : 0.85,
            }}
          >
            <Tooltip direction="top" offset={[0, -10]}>
              🚧 {jam.name} — {cleared ? 'تم تجاوزه' : 'نشط'}
            </Tooltip>
          </CircleMarker>
        );
      })}

      {/* Sensors ON the route */}
      {sensors.map((sensor) => {
        const pos = lonLatToLatLng(sensor.position);
        const isActive = data.activeSensors?.includes(sensor.id);

        return (
          <React.Fragment key={`sensor-${sensor.id}`}>
            {isMaalim && isActive && (
              <CircleMarker
                center={pos}
                radius={16}
                pathOptions={{
                  color: '#00ccff',
                  weight: 2,
                  fillColor: '#00ccff',
                  fillOpacity: 0.12,
                }}
              />
            )}
            <CircleMarker
              center={pos}
              radius={6}
              pathOptions={{
                color: isMaalim && isActive ? '#00ccff' : '#888',
                weight: 3,
                fillColor: isMaalim && isActive ? '#00ccff' : '#888',
                fillOpacity: 0.9,
              }}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                📡 {sensor.id} ({sensor.type}) {isMaalim && isActive ? '— نشط' : ''}
              </Tooltip>
            </CircleMarker>
          </React.Fragment>
        );
      })}

      {/* Ambulance marker */}
      {currentLatLng && !data.completed && (
        <Marker position={currentLatLng} icon={ambulanceIcon}>
          <Tooltip direction="top" offset={[0, -14]}>
            🚑 مركبة الطوارئ
          </Tooltip>
        </Marker>
      )}
    </MapContainer>
  );
}

// ================== Main component ==================
export default function RiyadhEmergencyComparisonSimulation() {
  const [simulationMode, setSimulationMode] = useState(null); // 'without-maalim' | 'with-maalim' | 'comparison'
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  // ✅ قابل للتعديل من الواجهة
  const [incidentsPerDay, setIncidentsPerDay] = useState(50);

  const sensors = useMemo(
    () => MAALIM_SENSORS_DEF.map((s) => ({ ...s, position: positionAt(EMERGENCY_ROUTE, s.t) })),
    [],
  );

  const jams = useMemo(
    () =>
      TRAFFIC_JAMS_DEF.map((j) => ({
        ...j,
        position: positionAt(EMERGENCY_ROUTE, (j.tStart + j.tEnd) / 2),
      })),
    [],
  );

  const [withoutMaalim, setWithoutMaalim] = useState(() => ({
    progress: 0,
    currentSpeed: 0,
    realTimeMinutes: 0,
    simulationSeconds: 0,
    jamDelaySeconds: 0,
    completed: false,
  }));

  const [withMaalim, setWithMaalim] = useState(() => ({
    progress: 0,
    activeSensors: [],
    currentSpeed: 0,
    realTimeMinutes: 0,
    simulationSeconds: 0,
    completed: false,
  }));

  // ✅ نتائج عربية كاملة
  const [showResults, setShowResults] = useState(false);
  const [results, setResults] = useState(null);

  const animationRef = useRef(null);
  const lastUpdateRef = useRef(null);
  const withoutDoneRef = useRef(false);
  const withDoneRef = useRef(false);

  const resetSimulation = useCallback(() => {
    setWithoutMaalim({
      progress: 0,
      currentSpeed: 0,
      realTimeMinutes: 0,
      simulationSeconds: 0,
      jamDelaySeconds: 0,
      completed: false,
    });

    setWithMaalim({
      progress: 0,
      activeSensors: [],
      currentSpeed: 0,
      realTimeMinutes: 0,
      simulationSeconds: 0,
      completed: false,
    });

    setShowResults(false);
    setResults(null);
    lastUpdateRef.current = null;
    withoutDoneRef.current = false;
    withDoneRef.current = false;
  }, []);

  const buildImpactText = (savedMin) => {
    // صياغة عرض تقديرية (بدون ادعاء طبي مباشر)
    if (savedMin >= 10) return 'أثر كبير — تقليل التأخر قد يرفع فرص النجاة في الحالات الحرجة.';
    if (savedMin >= 5) return 'أثر مهم — الاستجابة الأسرع تساعد في تقليل المضاعفات وتدهور الحالة.';
    if (savedMin > 0) return 'أثر إيجابي — وصول أسرع وتحسين إدارة الحركة حول مركبات الطوارئ.';
    return 'لا يوجد فرق ملحوظ في هذا السيناريو.';
  };

  const computeFinalResults = useCallback(() => {
    // نستخدم “القيم النهائية” من النموذج (REAL_DATA) لعرض ثابت وواضح
    // ويمكن لاحقاً تحويلها لاستخدام withMaalim.realTimeMinutes / withoutMaalim.realTimeMinutes
    const withoutMin = REAL_DATA.WITHOUT_MAALIM.totalTimeMin;
    const withMin = REAL_DATA.WITH_MAALIM.totalTimeMin;

    const savedMin = Math.max(0, withoutMin - withMin);
    const improvementPct = withoutMin > 0 ? (savedMin / withoutMin) * 100 : 0;

    const savedMinutesYearly = savedMin * incidentsPerDay * DAYS_PER_YEAR;
    const savedHoursYearly = savedMinutesYearly / 60;

    const impactText = buildImpactText(savedMin);

    // تأخير الازدحام من المحاكاة (بالدقائق) — من حالة “بدون معالم”
    const jamDelayMin = (withoutMaalim.jamDelaySeconds || 0) / 60;

    setResults({
      withoutMin,
      withMin,
      savedMin,
      improvementPct,
      incidentsPerDay,
      savedHoursYearly,
      impactText,
      jamDelayMin,
      note: 'الأرقام تقديرية مبنية على نموذج المحاكاة وقابلة للمعايرة ببيانات ميدانية.',
    });

    setShowResults(true);
  }, [incidentsPerDay, withoutMaalim.jamDelaySeconds]);

  const startSimulation = (mode) => {
    resetSimulation();
    setSimulationMode(mode);
    setTimeout(() => setIsRunning(true), 50);
  };

  useEffect(() => {
    if (!isRunning || isPaused) {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      return;
    }

    const animate = () => {
      const now = Date.now();
      if (!lastUpdateRef.current) lastUpdateRef.current = now;
      const deltaTime = Math.min((now - lastUpdateRef.current) / 1000, 0.1);
      lastUpdateRef.current = now;

      // -------- WITHOUT MAALIM (only jams slow it down) --------
      if (simulationMode === 'without-maalim' || simulationMode === 'comparison') {
        setWithoutMaalim((prev) => {
          if (prev.completed) {
            withoutDoneRef.current = true;
            return prev;
          }

          const newSimSec = prev.simulationSeconds + deltaTime;
          const newRealMin = newSimSec * (SIMULATION_SPEED / 60);

          const inJam = jams.some((j) => prev.progress >= j.tStart && prev.progress <= j.tEnd);
          const jamSeverity = jams
            .filter((j) => prev.progress >= j.tStart && prev.progress <= j.tEnd)
            .reduce((acc, j) => Math.max(acc, j.severity), 0);

          const targetTime = REAL_DATA.WITHOUT_MAALIM.totalTimeMin;
          const speedFactor = SIMULATION_SPEED / 60;

          let currentSpeed = REAL_DATA.WITHOUT_MAALIM.avgSpeedKmh + (Math.random() - 0.5) * 10;
          let progressIncrement = (deltaTime * speedFactor) / targetTime;

          if (inJam) {
            const slowdown = 1 - 0.75 * jamSeverity;
            progressIncrement *= Math.max(0.15, slowdown);
          }

          const newProgress = Math.min(prev.progress + progressIncrement, 1);
          const jamDelaySeconds = prev.jamDelaySeconds + (inJam ? deltaTime * SIMULATION_SPEED : 0);

          if (newProgress >= 1) {
            withoutDoneRef.current = true;
            return {
              ...prev,
              progress: 1,
              currentSpeed: 0,
              realTimeMinutes: REAL_DATA.WITHOUT_MAALIM.totalTimeMin,
              simulationSeconds: newSimSec,
              jamDelaySeconds,
              completed: true,
            };
          }

          return {
            ...prev,
            progress: newProgress,
            currentSpeed,
            realTimeMinutes: newRealMin,
            simulationSeconds: newSimSec,
            jamDelaySeconds,
          };
        });
      }

      // -------- WITH MAALIM (fast + sensors activate) --------
      if (simulationMode === 'with-maalim' || simulationMode === 'comparison') {
        setWithMaalim((prev) => {
          if (prev.completed) {
            withDoneRef.current = true;
            return prev;
          }

          const newSimSec = prev.simulationSeconds + deltaTime;
          const newRealMin = newSimSec * (SIMULATION_SPEED / 60);

          const targetTime = REAL_DATA.WITH_MAALIM.totalTimeMin;
          const newProgress = Math.min(newRealMin / targetTime, 1);
          const currentPos = positionAt(EMERGENCY_ROUTE, newProgress);

          const activeSensors = sensors
            .filter((s) => dist(currentPos, s.position) < 0.010)
            .map((s) => s.id);

          const currentSpeed = REAL_DATA.WITH_MAALIM.avgSpeedKmh + (Math.random() - 0.5) * 5;

          if (newProgress >= 1) {
            withDoneRef.current = true;
            return {
              ...prev,
              progress: 1,
              activeSensors,
              currentSpeed: 0,
              realTimeMinutes: REAL_DATA.WITH_MAALIM.totalTimeMin,
              simulationSeconds: newSimSec,
              completed: true,
            };
          }

          return {
            ...prev,
            progress: newProgress,
            activeSensors,
            currentSpeed,
            realTimeMinutes: newRealMin,
            simulationSeconds: newSimSec,
          };
        });
      }

      // finish check
      if (simulationMode === 'comparison') {
        if (withoutDoneRef.current && withDoneRef.current) {
          setIsRunning(false);
          // ✅ هنا نحسب لوحة النتائج العربية
          setTimeout(() => computeFinalResults(), 0);
          return;
        }
      } else if (simulationMode === 'without-maalim' && withoutDoneRef.current) {
        setIsRunning(false);
        return;
      } else if (simulationMode === 'with-maalim' && withDoneRef.current) {
        setIsRunning(false);
        return;
      }

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => animationRef.current && cancelAnimationFrame(animationRef.current);
  }, [isRunning, isPaused, simulationMode, jams, sensors, computeFinalResults]);

  const formatTime = (minutes) => {
    const mins = Math.floor(minutes);
    const secs = Math.round((minutes - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#07080c', color: '#eee', padding: 20 }}>
      <style>{`
        .legend-box{
          direction: rtl;
          background: rgba(10, 12, 18, 0.90);
          color: #fff;
          padding: 6px 8px;
          border-radius: 8px;
          border: 1px solid rgba(255,255,255,0.14);
          backdrop-filter: blur(6px);
          min-width: 140px;
          max-width: 180px;
          font-size: 11px;
          line-height: 1.25;
          box-shadow: 0 6px 18px rgba(0,0,0,0.30);
          z-index: 9999;
          font-family: system-ui, -apple-system, Segoe UI, Roboto, "Noto Sans Arabic", "IBM Plex Sans Arabic", Arial;
        }
        .legend-title { font-weight: 800; margin-bottom: 4px; font-size: 11px; }
        .legend-row { display:flex; align-items:center; gap:6px; margin:3px 0; opacity: 0.95; }
        .legend-line { width:14px; height:3px; display:inline-block; border-radius:2px; }
        .legend-dot { width:8px; height:8px; display:inline-block; border-radius:50%; border:2px solid; }

        .ambulance-divicon { background: transparent !important; border: none !important; }
        .ambulance-badge{
          width: 32px;
          height: 32px;
          border-radius: 999px;
          background: rgba(0,0,0,0.75);
          border: 2px solid;
          display:flex;
          align-items:center;
          justify-content:center;
        }
        .ambulance-emoji{ font-size: 18px; line-height: 1; }

        .results-card{
          background: linear-gradient(135deg, rgba(0,255,136,0.12), rgba(0,204,255,0.10));
          border: 1px solid rgba(0,255,136,0.35);
          border-radius: 14px;
          padding: 14px;
        }
        .results-grid{
          margin-top: 12px;
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        .results-tile{
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 12px;
          padding: 10px;
        }
        .muted{ color:#aaa; font-size: 11px; }
        .big{ font-size: 22px; font-weight: 900; margin-top: 4px; }
        .impact{
          margin-top: 10px;
          background: rgba(0,0,0,0.25);
          border: 1px solid rgba(255,255,255,0.10);
          border-radius: 12px;
          padding: 12px;
        }
        input[type="number"]{
          width: 100px;
          padding: 6px 8px;
          border-radius: 10px;
          border: 1px solid rgba(255,255,255,0.12);
          background: rgba(0,0,0,0.25);
          color: #fff;
          outline: none;
        }
      `}</style>

      <header style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0 }}>معالم</h2>
          <div style={{ fontSize: 12, color: '#aaa', marginTop: 4 }}>
            محاكاة ممر طوارئ ذكي باستخدام إنترنت الأشياء (حساسات + إدارة ازدحام)
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ fontSize: 12, color: '#aaa' }}>
            بلاغات/يوم:
            <span style={{ marginRight: 8 }} />
            <input
              type="number"
              min={1}
              value={incidentsPerDay}
              onChange={(e) => setIncidentsPerDay(Math.max(1, Number(e.target.value) || 1))}
              disabled={isRunning}
              title="يمكنك تعديل الافتراض السنوي قبل التشغيل"
            />
          </div>

          {simulationMode && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setIsPaused((p) => !p)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid #333',
                  background: isPaused ? '#0b3' : '#12141b',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                {isPaused ? '▶ استئناف' : '⏸ إيقاف'}
              </button>

              <button
                onClick={() => {
                  setIsRunning(false);
                  setIsPaused(false);
                  resetSimulation();
                  setSimulationMode(null);
                }}
                style={{
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid #552',
                  background: '#221',
                  color: '#ffcc88',
                  cursor: 'pointer',
                }}
              >
                ✕ إلغاء
              </button>
            </div>
          )}
        </div>
      </header>

      {!simulationMode && (
        <div style={{ marginTop: 18, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            onClick={() => startSimulation('without-maalim')}
            style={{
              padding: '12px 16px',
              borderRadius: 12,
              border: '1px solid #f44',
              background: '#241014',
              color: '#ff99aa',
              cursor: 'pointer',
              minWidth: 220,
            }}
          >
            🚦 بدون معالم
          </button>

          <button
            onClick={() => startSimulation('with-maalim')}
            style={{
              padding: '12px 16px',
              borderRadius: 12,
              border: '1px solid #0f8',
              background: '#0b1e15',
              color: '#b2ffdd',
              cursor: 'pointer',
              minWidth: 220,
            }}
          >
            📡 مع معالم
          </button>

          <button
            onClick={() => startSimulation('comparison')}
            style={{
              padding: '12px 16px',
              borderRadius: 12,
              border: '1px solid #08f',
              background: '#0b1626',
              color: '#bfe1ff',
              cursor: 'pointer',
              minWidth: 220,
            }}
          >
            ⚡ مقارنة
          </button>
        </div>
      )}

      {simulationMode === 'comparison' && (
        <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ border: '1px solid #442', borderRadius: 14, padding: 10, background: '#0d0f16' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#aaa' }}>
              <span style={{ color: '#ff99aa' }}>🚦 بدون معالم</span>
              <span>الوقت: {formatTime(withoutMaalim.realTimeMinutes)}</span>
            </div>
            <div style={{ height: 360, marginTop: 8 }}>
              <MiniMapLeaflet data={withoutMaalim} isMaalim={false} sensors={sensors} jams={jams} />
            </div>
          </div>

          <div style={{ border: '1px solid #244', borderRadius: 14, padding: 10, background: '#0d0f16' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#aaa' }}>
              <span style={{ color: '#b2ffdd' }}>📡 مع معالم</span>
              <span>الوقت: {formatTime(withMaalim.realTimeMinutes)}</span>
            </div>
            <div style={{ height: 360, marginTop: 8 }}>
              <MiniMapLeaflet data={withMaalim} isMaalim={true} sensors={sensors} jams={jams} />
            </div>
          </div>

          {/* ✅ لوحة النتائج الجديدة */}
          {showResults && results && (
            <div className="results-card" style={{ gridColumn: '1 / -1', marginTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 900, color: '#b2ffdd' }}>📊 نتائج المحاكاة</div>
                  <div className="muted" style={{ marginTop: 4 }}>{results.note}</div>
                </div>

                <div
                  style={{
                    fontSize: 12,
                    color: '#ddd',
                    background: 'rgba(0,0,0,0.25)',
                    border: '1px solid rgba(255,255,255,0.10)',
                    padding: '8px 10px',
                    borderRadius: 12,
                  }}
                >
                  افتراض: <b>{results.incidentsPerDay}</b> بلاغ/يوم
                </div>
              </div>

              <div className="results-grid">
                <div className="results-tile">
                  <div className="muted">الوقت بدون “معالم”</div>
                  <div className="big" style={{ color: '#ff99aa' }}>{results.withoutMin} دقيقة</div>
                </div>

                <div className="results-tile">
                  <div className="muted">الوقت مع “معالم”</div>
                  <div className="big" style={{ color: '#b2ffdd' }}>{results.withMin} دقيقة</div>
                </div>

                <div className="results-tile">
                  <div className="muted">الوقت الموفر</div>
                  <div className="big" style={{ color: '#00ff88' }}>{results.savedMin.toFixed(1)} دقيقة</div>
                  <div className="muted" style={{ color: '#9bead0' }}>تحسن {results.improvementPct.toFixed(1)}٪</div>
                </div>

                <div className="results-tile">
                  <div className="muted">ساعات موفرة سنوياً</div>
                  <div className="big" style={{ color: '#00ccff' }}>
                    {Math.round(results.savedHoursYearly).toLocaleString('ar-SA')} ساعة
                  </div>
                </div>
              </div>

              <div className="impact">
                <div className="muted">تأثير الازدحام (في سيناريو بدون معالم)</div>
                <div style={{ marginTop: 4, fontSize: 13, fontWeight: 700, color: '#ffcc88' }}>
                  ⏱️ تأخير الازدحام داخل المحاكاة: {results.jamDelayMin.toFixed(1)} دقيقة
                </div>

                <div style={{ marginTop: 10 }}>
                  <div className="muted">الأثر على الأرواح (تقديري)</div>
                  <div style={{ marginTop: 4, fontSize: 14, fontWeight: 900, color: '#ffaa00' }}>
                    🏥 {results.impactText}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {(simulationMode === 'without-maalim' || simulationMode === 'with-maalim') && (
        <div style={{ marginTop: 16, border: '1px solid #222', borderRadius: 14, padding: 10, background: '#0d0f16' }}>
          <div style={{ fontSize: 12, color: '#aaa', display: 'flex', justifyContent: 'space-between' }}>
            <span>{simulationMode === 'without-maalim' ? '🚦 بدون معالم' : '📡 مع معالم'}</span>
            <span>
              الوقت: {formatTime(simulationMode === 'without-maalim' ? withoutMaalim.realTimeMinutes : withMaalim.realTimeMinutes)}
            </span>
          </div>

          <div style={{ height: 460, marginTop: 8 }}>
            <MiniMapLeaflet
              data={simulationMode === 'without-maalim' ? withoutMaalim : withMaalim}
              isMaalim={simulationMode === 'with-maalim'}
              sensors={sensors}
              jams={jams}
            />
          </div>
        </div>
      )}
    </div>
  );
}
