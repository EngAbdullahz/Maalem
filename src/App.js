import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';

import {
  MapContainer,
  TileLayer,
  Polyline,
  CircleMarker,
  Tooltip,
} from 'react-leaflet';

import 'leaflet/dist/leaflet.css';

// ================== البيانات الأساسية ==================

// إشارات المرور (ما زالت [lon, lat] داخلياً)
const TRAFFIC_LIGHTS = [
  { id: 2, name: 'الملك فهد / التحلية', position:[46.680507,24.695125]},
  { id: 3, name: 'الملك فهد / الملك عبدالله', position: [46.6889, 24.7234] },
  { id: 4, name: 'العليا / طريق مكة', position: [ 46.692029, 24.680142] },
  { id: 5, name: 'الملك عبدالعزيز / المطار', position: [46.7234, 24.7456] },
  { id: 6, name: 'الدائري الشمالي / الملك فهد', position: [46.6734, 24.7567] },
  { id: 7, name: 'الدائري الشرقي / خريص', position: [46.7823, 24.7123] },
  { id: 8, name: 'الإمام سعود / العليا', position: [46.6945, 24.7312] },
];

// أجهزة معالم
const MAALIM_SENSORS = [

  { id: 's3', type: 'مسار', position: [46.649815, 24.675021] },

  { id: 's5', type: 'مرور', position: [46.664392,24.675177], },

];

// 🔁 Helper: تحويل من [lon, lat] إلى [lat, lon] لـ Leaflet
const lonLatToLatLng = ([lon, lat]) => [lat, lon];

// مسار الطوارئ (ما زال [lon, lat] داخلياً)
// يمكنك تعديل هذه النقاط لاحقاً لتطابق مسار فعلي من Google Maps (King Fahd ➜ KFSH)
const EMERGENCY_ROUTE = [
 [46.642630, 24.676833],
 [46.645655, 24.676592],
 [46.649815, 24.675021],
 [46.654502, 24.675153],
 [46.664392,24.675177], 
 [46.674636, 24.675027],
];

// المستشفى (إحداثيات تقريبية، [lon, lat])
const HOSPITAL = {
  name: 'مستشفى الملك فيصل التخصصي ومركز الأبحاث',
  // lat, lon ≈ (24.66968, 46.678833) → نخزن [lon, lat]
  position: [46.674906, 24.674524],
};

// ======= البيانات الحقيقية من الدراسات (كما هي) =======
const REAL_DATA = {
  ROUTE_DISTANCE_KM: 12.5,

  WITHOUT_MAALIM: {
    avgResponseTime: 13,
    avgSpeedKmh: 55,
    avgTravelTime: 14,
    totalTimeMin: 27,
    redLightWaitAvg: 45,
    expectedStops: 4,
    trafficDelayMin: 5,
  },

  WITH_MAALIM: {
    avgResponseTime: 8,
    avgSpeedKmh: 80,
    avgTravelTime: 7,
    totalTimeMin: 15,
    redLightWaitAvg: 0,
    expectedStops: 0,
  },

  INTERNATIONAL_STANDARD: 8,
  AUSTRALIA_AVG: 8,
  JAPAN_AVG: 5,
};

// سرعة المحاكاة: 1 ثانية حقيقية = 1 دقيقة حقيقية (في المنطق)
const SIMULATION_SPEED = 60;

// ================== مكون الخريطة (Leaflet) ==================

const MiniMapLeaflet = ({ data, isMaalim }) => {
  const routeLatLng = EMERGENCY_ROUTE.map(lonLatToLatLng);
  const hospitalLatLng = lonLatToLatLng(HOSPITAL.position);
  const startLatLng = routeLatLng[0];

  const ambulanceLatLng =
    data.position && data.progress > 0
      ? lonLatToLatLng(data.position)
      : null;

  return (
    <MapContainer
      center={startLatLng}
      zoom={13}
      style={{ width: '100%', height: '100%', borderRadius: 12 }}
      scrollWheelZoom={false}
      dragging={false}
      doubleClickZoom={false}
      zoomControl={false}
      attributionControl={false}
    >
      <TileLayer
        // يمكنك تبديل التايل لاحقاً لو تحب
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {/* مسار كامل */}
      <Polyline
        positions={routeLatLng}
        pathOptions={{
          color: isMaalim ? '#00ff88' : '#ff4444',
          weight: 6,
          dashArray: isMaalim ? null : '10 6',
        }}
      />

      {/* إشارات المرور */}
      {data.trafficLights &&
        data.trafficLights.map((light) => {
          const [lon, lat] = light.position;
          const pos = lonLatToLatLng([lon, lat]);
          const isGreen = light.status === 'green';
          const isWaiting = light.status === 'red-waiting';

          const color = isGreen
            ? '#00ff88'
            : isWaiting
            ? '#ff9900'
            : '#ff3333';

          return (
            <CircleMarker
              key={`tl-${light.id}`}
              center={pos}
              radius={8}
              pathOptions={{ color, weight: 3, fillColor: color, fillOpacity: 0.8 }}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                {light.name} –{' '}
                {isGreen
                  ? 'أخضر'
                  : isWaiting
                  ? 'انتظار مركبة الطوارئ'
                  : 'أحمر'}
              </Tooltip>
            </CircleMarker>
          );
        })}

      {/* أجهزة معالم */}
      {MAALIM_SENSORS.map((sensor) => {
        const pos = lonLatToLatLng(sensor.position);
        const isActive =
          data.activeSensors && data.activeSensors.includes(sensor.id);

        return (
          <React.Fragment key={`sensor-${sensor.id}`}>
            {isActive && (
              <CircleMarker
                center={pos}
                radius={16}
                pathOptions={{
                  color: '#00ccff',
                  weight: 2,
                  fillColor: '#00ccff',
                  fillOpacity: 0.1,
                }}
              />
            )}
            <CircleMarker
              center={pos}
              radius={6}
              pathOptions={{
                color: isActive ? '#00ccff' : '#888',
                weight: 3,
                fillColor: isActive ? '#00ccff' : '#888',
                fillOpacity: 0.9,
              }}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                جهاز معالم ({sensor.type}) – {sensor.id}{' '}
                {isActive ? '– نشط' : ''}
              </Tooltip>
            </CircleMarker>
          </React.Fragment>
        );
      })}

      {/* المستشفى */}
      <CircleMarker
        center={hospitalLatLng}
        radius={12}
        pathOptions={{
          color: '#ff2d6f',
          weight: 4,
          fillColor: '#ff2d6f',
          fillOpacity: 0.9,
        }}
      >
        <Tooltip direction="top" offset={[0, -10]}>
          🏥 {HOSPITAL.name}
        </Tooltip>
      </CircleMarker>

      {/* مركبة الطوارئ */}
      {ambulanceLatLng && !data.completed && (
        <CircleMarker
          center={ambulanceLatLng}
          radius={10}
          pathOptions={{
            color: isMaalim ? '#00ff88' : '#ff4444',
            weight: 3,
            fillColor: isMaalim ? '#00ff88' : '#ff4444',
            fillOpacity: 0.9,
          }}
        >
          <Tooltip direction="top" offset={[0, -10]}>
            🚑 مركبة الطوارئ
          </Tooltip>
        </CircleMarker>
      )}

      {/* علامة الوصول */}
      {data.completed && (
        <CircleMarker
          center={hospitalLatLng}
          radius={16}
          pathOptions={{
            color: isMaalim ? '#00ff88' : '#ffaa00',
            weight: 4,
            fillColor: isMaalim ? '#00ff88' : '#ffaa00',
            fillOpacity: 0.8,
          }}
        >
          <Tooltip direction="top" offset={[0, -10]}>
            ✓ وصلت المركبة إلى المستشفى
          </Tooltip>
        </CircleMarker>
      )}
    </MapContainer>
  );
};

// ================== مكون المحاكاة الرئيسي ==================

export default function RiyadhEmergencyComparisonSimulation() {
  const [simulationMode, setSimulationMode] = useState(null); // 'without-maalim' | 'with-maalim' | 'comparison'
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  // حالة بدون معالم
  const [withoutMaalim, setWithoutMaalim] = useState({
    progress: 0,
    position: EMERGENCY_ROUTE[0],
    trafficLights: TRAFFIC_LIGHTS.map((l) => ({
      ...l,
      status: 'red',
      waitTime: 0,
    })),
    currentSpeed: 0,
    realTimeMinutes: 0,
    simulationSeconds: 0,
    redLightStops: 0,
    totalWaitTime: 0,
    stuckInTraffic: false,
    completed: false,
  });

  // حالة مع معالم
  const [withMaalim, setWithMaalim] = useState({
    progress: 0,
    position: EMERGENCY_ROUTE[0],
    trafficLights: TRAFFIC_LIGHTS.map((l) => ({ ...l, status: 'red' })),
    activeSensors: [],
    corridorSegments: [],
    currentSpeed: 0,
    realTimeMinutes: 0,
    simulationSeconds: 0,
    signalsControlled: 0,
    completed: false,
  });

  const [comparisonStats, setComparisonStats] = useState(null);
  const [showResults, setShowResults] = useState(false);

  const animationRef = useRef(null);
  const lastUpdateRef = useRef(null);
  const withoutMaalimCompletedRef = useRef(false);
  const withMaalimCompletedRef = useRef(false);

  // مسافة تقريبية (إحداثيات مسطحة)
  const getDistance = (p1, p2) => {
    return Math.sqrt(
      Math.pow(p1[0] - p2[0], 2) + Math.pow(p1[1] - p2[1], 2),
    );
  };

  // نقطة على المسار (بين النقاط)
  const getPositionAlongRoute = useCallback((progress) => {
    const totalSegments = EMERGENCY_ROUTE.length - 1;
    const segmentProgress = progress * totalSegments;
    const segmentIndex = Math.min(
      Math.floor(segmentProgress),
      totalSegments - 1,
    );
    const segmentFraction = segmentProgress - segmentIndex;

    const start = EMERGENCY_ROUTE[segmentIndex];
    const end =
      EMERGENCY_ROUTE[
        Math.min(segmentIndex + 1, EMERGENCY_ROUTE.length - 1)
      ];

    return [
      start[0] + (end[0] - start[0]) * segmentFraction,
      start[1] + (end[1] - start[1]) * segmentFraction,
    ];
  }, []);

  const resetSimulation = useCallback(() => {
    setWithoutMaalim({
      progress: 0,
      position: EMERGENCY_ROUTE[0],
      trafficLights: TRAFFIC_LIGHTS.map((l) => ({
        ...l,
        status: 'red',
        waitTime: 0,
      })),
      currentSpeed: 0,
      realTimeMinutes: 0,
      simulationSeconds: 0,
      redLightStops: 0,
      totalWaitTime: 0,
      stuckInTraffic: false,
      completed: false,
    });

    setWithMaalim({
      progress: 0,
      position: EMERGENCY_ROUTE[0],
      trafficLights: TRAFFIC_LIGHTS.map((l) => ({
        ...l,
        status: 'red',
      })),
      activeSensors: [],
      corridorSegments: [],
      currentSpeed: 0,
      realTimeMinutes: 0,
      simulationSeconds: 0,
      signalsControlled: 0,
      completed: false,
    });

    setComparisonStats(null);
    setShowResults(false);
    lastUpdateRef.current = null;
    withoutMaalimCompletedRef.current = false;
    withMaalimCompletedRef.current = false;
  }, []);

  const calculateFinalStats = useCallback(() => {
    const withoutTime = withoutMaalim.realTimeMinutes || REAL_DATA.WITHOUT_MAALIM.totalTimeMin;
    const withTime = withMaalim.realTimeMinutes || REAL_DATA.WITH_MAALIM.totalTimeMin;
    const timeSaved = withoutTime - withTime;
    const percentImprovement =
      withoutTime > 0
        ? ((timeSaved / withoutTime) * 100).toFixed(1)
        : 0;

    setComparisonStats({
      withoutMaalim: {
        totalTime: withoutTime.toFixed(1),
        avgSpeed: REAL_DATA.WITHOUT_MAALIM.avgSpeedKmh,
        redLightStops: withoutMaalim.redLightStops,
        totalWaitTime: (withoutMaalim.totalWaitTime / 60).toFixed(1),
        trafficDelays: REAL_DATA.WITHOUT_MAALIM.trafficDelayMin,
      },
      withMaalim: {
        totalTime: withTime.toFixed(1),
        avgSpeed: REAL_DATA.WITH_MAALIM.avgSpeedKmh,
        signalsControlled: withMaalim.signalsControlled,
        corridorEfficiency: '٩٨٪',
        zeroStops: true,
      },
      comparison: {
        timeSaved: timeSaved.toFixed(1),
        percentImprovement,
        livesImpact:
          timeSaved > 10
            ? 'حرج - قد ينقذ حياة'
            : timeSaved > 5
            ? 'كبير - فائدة طبية مهمة'
            : 'مهم - استجابة أسرع',
        annualProjection: Math.round(timeSaved * 365 * 50),
      },
    });
    setShowResults(true);
  }, [withoutMaalim, withMaalim]);

  // حلقة المحاكاة
  useEffect(() => {
    if (!isRunning || isPaused) {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      return;
    }

    const animate = () => {
      const now = Date.now();
      if (!lastUpdateRef.current) {
        lastUpdateRef.current = now;
      }
      const deltaTime = Math.min(
        (now - lastUpdateRef.current) / 1000,
        0.1,
      );
      lastUpdateRef.current = now;

      // بدون معالم
      if (
        simulationMode === 'without-maalim' ||
        simulationMode === 'comparison'
      ) {
        setWithoutMaalim((prev) => {
          if (prev.completed) {
            withoutMaalimCompletedRef.current = true;
            return prev;
          }

          const newSimulationSeconds =
            prev.simulationSeconds + deltaTime;
          const newRealTimeMinutes =
            newSimulationSeconds * (SIMULATION_SPEED / 60);

          const currentPosition = getPositionAlongRoute(prev.progress);
          let isWaitingAtLight = false;
          let newRedLightStops = prev.redLightStops;
          let newWaitTime = prev.totalWaitTime;

          const newLights = prev.trafficLights.map((light) => {
            const distance = getDistance(
              currentPosition,
              light.position,
            );
            const isAhead = light.position[1] > currentPosition[1];

            const cycleTime = 30;
            const elapsed = newSimulationSeconds;
            const lightPhase =
              ((elapsed + light.id * 7) % cycleTime) / cycleTime;
            const shouldBeGreen =
              lightPhase > 0.4 && lightPhase < 0.7;

            if (distance < 0.012 && isAhead) {
              if (!shouldBeGreen) {
                isWaitingAtLight = true;
                if (light.status !== 'red-waiting') {
                  newRedLightStops++;
                }
                newWaitTime += deltaTime * SIMULATION_SPEED;
                return { ...light, status: 'red-waiting' };
              }
              return { ...light, status: 'green' };
            }

            return {
              ...light,
              status: shouldBeGreen ? 'green' : 'red',
            };
          });

          const targetTime = REAL_DATA.WITHOUT_MAALIM.totalTimeMin;
          let currentSpeed;
          let progressIncrement;

          if (isWaitingAtLight) {
            currentSpeed = 0;
            progressIncrement =
              (deltaTime * 0.05) / targetTime;
          } else {
            currentSpeed =
              REAL_DATA.WITHOUT_MAALIM.avgSpeedKmh +
              (Math.random() - 0.5) * 10;
            const speedFactor = SIMULATION_SPEED / 60;
            progressIncrement =
              (deltaTime * speedFactor) / targetTime;
          }

          const newProgress = Math.min(
            prev.progress + progressIncrement,
            1,
          );
          const newPosition = getPositionAlongRoute(newProgress);

          if (newProgress >= 1) {
            withoutMaalimCompletedRef.current = true;
            return {
              ...prev,
              progress: 1,
              position:
                EMERGENCY_ROUTE[EMERGENCY_ROUTE.length - 1],
              trafficLights: newLights,
              currentSpeed: 0,
              realTimeMinutes:
                REAL_DATA.WITHOUT_MAALIM.totalTimeMin,
              simulationSeconds: newSimulationSeconds,
              redLightStops: newRedLightStops,
              totalWaitTime: newWaitTime,
              completed: true,
            };
          }

          return {
            ...prev,
            progress: newProgress,
            position: newPosition,
            trafficLights: newLights,
            currentSpeed,
            realTimeMinutes: newRealTimeMinutes,
            simulationSeconds: newSimulationSeconds,
            redLightStops: newRedLightStops,
            totalWaitTime: newWaitTime,
          };
        });
      }

      // مع معالم
      if (
        simulationMode === 'with-maalim' ||
        simulationMode === 'comparison'
      ) {
        setWithMaalim((prev) => {
          if (prev.completed) {
            withMaalimCompletedRef.current = true;
            return prev;
          }

          const newSimulationSeconds =
            prev.simulationSeconds + deltaTime;
          const newRealTimeMinutes =
            newSimulationSeconds * (SIMULATION_SPEED / 60);

          const targetTime = REAL_DATA.WITH_MAALIM.totalTimeMin;
          const newProgress = Math.min(
            newRealTimeMinutes / targetTime,
            1,
          );

          const currentPosition = getPositionAlongRoute(newProgress);
          let signalsControlled = prev.signalsControlled;

          const newLights = prev.trafficLights.map((light) => {
            const distance = getDistance(
              currentPosition,
              light.position,
            );
            const isAhead = light.position[1] > currentPosition[1];

            if (distance < 0.03 && isAhead) {
              if (light.status !== 'green') {
                signalsControlled++;
              }
              return { ...light, status: 'green' };
            }
            return { ...light, status: 'red' };
          });

          const activeSensors = MAALIM_SENSORS.filter(
            (s) => getDistance(currentPosition, s.position) < 0.025,
          ).map((s) => s.id);

          const totalSegments = EMERGENCY_ROUTE.length - 1;
          const currentSegment = Math.floor(
            newProgress * totalSegments,
          );
          const corridorSegments = [];
          for (
            let i = 0;
            i < Math.min(currentSegment + 3, totalSegments);
            i++
          ) {
            if (EMERGENCY_ROUTE[i] && EMERGENCY_ROUTE[i + 1]) {
              corridorSegments.push({
                start: EMERGENCY_ROUTE[i],
                end: EMERGENCY_ROUTE[i + 1],
                active: i <= currentSegment,
                ahead: i > currentSegment,
              });
            }
          }

          const currentSpeed =
            REAL_DATA.WITH_MAALIM.avgSpeedKmh +
            (Math.random() - 0.5) * 5;
          const newPosition = getPositionAlongRoute(newProgress);

          if (newProgress >= 1) {
            withMaalimCompletedRef.current = true;
            return {
              ...prev,
              progress: 1,
              position:
                EMERGENCY_ROUTE[EMERGENCY_ROUTE.length - 1],
              trafficLights: newLights,
              activeSensors,
              corridorSegments,
              currentSpeed: 0,
              realTimeMinutes: REAL_DATA.WITH_MAALIM.totalTimeMin,
              simulationSeconds: newSimulationSeconds,
              signalsControlled,
              completed: true,
            };
          }

          return {
            ...prev,
            progress: newProgress,
            position: newPosition,
            trafficLights: newLights,
            activeSensors,
            corridorSegments,
            currentSpeed,
            realTimeMinutes: newRealTimeMinutes,
            simulationSeconds: newSimulationSeconds,
            signalsControlled,
          };
        });
      }

      // إنهاء المحاكاة
      if (simulationMode === 'comparison') {
        if (
          withoutMaalimCompletedRef.current &&
          withMaalimCompletedRef.current
        ) {
          setIsRunning(false);
          calculateFinalStats();
          return;
        }
      } else if (
        simulationMode === 'without-maalim' &&
        withoutMaalimCompletedRef.current
      ) {
        setIsRunning(false);
        return;
      } else if (
        simulationMode === 'with-maalim' &&
        withMaalimCompletedRef.current
      ) {
        setIsRunning(false);
        return;
      }

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [
    isRunning,
    isPaused,
    simulationMode,
    getPositionAlongRoute,
    calculateFinalStats,
  ]);

  const startSimulation = (mode) => {
    resetSimulation();
    setSimulationMode(mode);
    setTimeout(() => setIsRunning(true), 100);
  };

  const formatTime = (minutes) => {
    const mins = Math.floor(minutes);
    const secs = Math.round((minutes - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // ================== الواجهة ==================

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100vh',
        background:
          'radial-gradient(circle at top, #1a2a3a 0, #05060a 55%)',
        color: '#eee',
        fontFamily:
          "'IBM Plex Sans Arabic', 'Noto Sans Arabic', sans-serif",
        padding: 24,
      }}
    >
      <header
        style={{
          marginBottom: 24,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>
            الممر الذكي للطوارئ – محاكاة الرياض
          </h1>
          <p style={{ margin: '4px 0', fontSize: 13, color: '#aaa' }}>
            مقارنة زمن الاستجابة مع وبدون نظام معالم (مبني على بيانات
            الهلال الأحمر السعودي تقريبية).
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {simulationMode && (
            <button
              onClick={() => setIsPaused(!isPaused)}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: '1px solid #555',
                background: isPaused ? '#0a3' : '#222',
                color: '#fff',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {isPaused ? '▶ استئناف' : '⏸ إيقاف مؤقت'}
            </button>
          )}
          {simulationMode && (
            <button
              onClick={() => {
                setIsRunning(false);
                setIsPaused(false);
                resetSimulation();
                setSimulationMode(null);
              }}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: '1px solid #a33',
                background: '#311',
                color: '#f88',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              ✕ إلغاء
            </button>
          )}
        </div>
      </header>

      {!simulationMode && (
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          <div
            style={{
              display: 'flex',
              gap: 16,
              marginBottom: 20,
              flexWrap: 'wrap',
            }}
          >
            <button
              onClick={() => startSimulation('without-maalim')}
              style={{
                flex: 1,
                minWidth: 180,
                padding: 16,
                borderRadius: 12,
                border: '1px solid #f44',
                background: '#2b1010',
                color: '#f88',
                cursor: 'pointer',
              }}
            >
              🚦 محاكاة بدون معالم
              <div style={{ fontSize: 12, color: '#ccc', marginTop: 4 }}>
                زمن وصول متوقع ~ ٢٧ دقيقة
              </div>
            </button>
            <button
              onClick={() => startSimulation('with-maalim')}
              style={{
                flex: 1,
                minWidth: 180,
                padding: 16,
                borderRadius: 12,
                border: '1px solid #0f8',
                background: '#062016',
                color: '#9f9',
                cursor: 'pointer',
              }}
            >
              📡 محاكاة مع معالم
              <div style={{ fontSize: 12, color: '#ccc', marginTop: 4 }}>
                زمن وصول مستهدف ~ ١٥ دقيقة
              </div>
            </button>
            <button
              onClick={() => startSimulation('comparison')}
              style={{
                flex: 1,
                minWidth: 180,
                padding: 16,
                borderRadius: 12,
                border: '1px solid #0cf',
                background: '#05202a',
                color: '#8fe8ff',
                cursor: 'pointer',
              }}
            >
              ⚡ مقارنة جنباً إلى جنب
              <div style={{ fontSize: 12, color: '#ccc', marginTop: 4 }}>
                عرض المسارين في نفس الوقت + إحصائيات
              </div>
            </button>
          </div>

          <div
            style={{
              fontSize: 13,
              color: '#aaa',
              background: '#111',
              borderRadius: 12,
              padding: 12,
              border: '1px solid #333',
            }}
          >
            <strong>ملاحظة:</strong> يمكنك تعديل نقاط المسار في{' '}
            <code>EMERGENCY_ROUTE</code> لتطابق مسار فعلي من طريق الملك
            فهد إلى مستشفى الملك فيصل. Leaflet سيعرضها بدقة على الخريطة،
            بدون الحاجة لأي تحويل يدوي للإحداثيات.
          </div>
        </div>
      )}

      {/* وضع المقارنة */}
      {simulationMode === 'comparison' && (
        <div style={{ marginTop: 16 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 16,
              marginBottom: 16,
            }}
          >
            <div
              style={{
                background: '#1b1010',
                borderRadius: 12,
                padding: 12,
                border: '1px solid #f44',
              }}
            >
              <h3 style={{ marginTop: 0, fontSize: 15, color: '#f88' }}>
                🚦 بدون معالم
              </h3>
              <div style={{ height: 300 }}>
                <MiniMapLeaflet
                  data={withoutMaalim}
                  isMaalim={false}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: 8,
                  fontSize: 12,
                  color: '#ddd',
                }}
              >
                <span>
                  الوقت: {formatTime(withoutMaalim.realTimeMinutes)}
                </span>
                <span>
                  السرعة: {withoutMaalim.currentSpeed.toFixed(0)} كم/س
                </span>
                <span>التوقفات: {withoutMaalim.redLightStops}</span>
              </div>
            </div>

            <div
              style={{
                background: '#071b12',
                borderRadius: 12,
                padding: 12,
                border: '1px solid #0f8',
              }}
            >
              <h3 style={{ marginTop: 0, fontSize: 15, color: '#9f9' }}>
                📡 مع معالم
              </h3>
              <div style={{ height: 300 }}>
                <MiniMapLeaflet data={withMaalim} isMaalim={true} />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: 8,
                  fontSize: 12,
                  color: '#ddd',
                }}
              >
                <span>
                  الوقت: {formatTime(withMaalim.realTimeMinutes)}
                </span>
                <span>
                  السرعة: {withMaalim.currentSpeed.toFixed(0)} كم/س
                </span>
                <span>
                  إشارات محكومة: {withMaalim.signalsControlled}
                </span>
              </div>
            </div>
          </div>

          {showResults && comparisonStats && (
            <div
              style={{
                marginTop: 16,
                padding: 16,
                borderRadius: 12,
                background: '#111',
                border: '1px solid #0f8',
                color: '#eee',
                fontSize: 13,
              }}
            >
              <h3 style={{ marginTop: 0, fontSize: 16 }}>
                📊 ملخص الأثر
              </h3>
              <p style={{ margin: 0 }}>
                توفير زمني مقداره{' '}
                <strong>
                  {comparisonStats.comparison.timeSaved} دقيقة
                </strong>{' '}
                لكل بلاغ طارئ (تحسين{' '}
                {comparisonStats.comparison.percentImprovement}% تقريباً).
              </p>
              <p style={{ margin: '4px 0' }}>
                تصنيف الأثر الطبي:{' '}
                <strong>
                  {comparisonStats.comparison.livesImpact}
                </strong>
              </p>
            </div>
          )}
        </div>
      )}

      {/* وضع منفرد */}
      {(simulationMode === 'without-maalim' ||
        simulationMode === 'with-maalim') && (
        <div style={{ marginTop: 16 }}>
          <div
            style={{
              maxWidth: 900,
              margin: '0 auto',
              background: '#111',
              borderRadius: 12,
              border: '1px solid #333',
              padding: 12,
            }}
          >
            <div style={{ height: 360, marginBottom: 8 }}>
              <MiniMapLeaflet
                data={
                  simulationMode === 'with-maalim'
                    ? withMaalim
                    : withoutMaalim
                }
                isMaalim={simulationMode === 'with-maalim'}
              />
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                color: '#ddd',
              }}
            >
              <span>
                الوقت:{' '}
                {formatTime(
                  simulationMode === 'with-maalim'
                    ? withMaalim.realTimeMinutes
                    : withoutMaalim.realTimeMinutes,
                )}
              </span>
              <span>
                السرعة:{' '}
                {(
                  simulationMode === 'with-maalim'
                    ? withMaalim.currentSpeed
                    : withoutMaalim.currentSpeed
                ).toFixed(0)}{' '}
                كم/س
              </span>
              <span>
                التقدم:{' '}
                {Math.round(
                  (simulationMode === 'with-maalim'
                    ? withMaalim.progress
                    : withoutMaalim.progress) * 100,
                )}
                %
              </span>
            </div>
          </div>
        </div>
      )}

      {/* زر إعادة التشغيل بعد انتهاء المقارنة */}
      {simulationMode && !isRunning && (
        <div style={{ marginTop: 24, textAlign: 'center' }}>
          <button
            onClick={() => {
              resetSimulation();
              setSimulationMode(null);
            }}
            style={{
              padding: '10px 24px',
              borderRadius: 10,
              border: '1px solid #555',
              background: '#222',
              color: '#eee',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            🔄 تشغيل محاكاة جديدة
          </button>
        </div>
      )}
    </div>
  );
}
