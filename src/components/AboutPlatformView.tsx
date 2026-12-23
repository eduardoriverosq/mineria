import {
  AlertTriangle,
  Award,
  Cpu,
  Database,
  ExternalLink,
  Layers,
  Mail,
  Satellite,
} from 'lucide-react';

export function AboutPlatformView() {
  return (
    <div className="h-full overflow-y-auto bg-[#080C12]">
      <div className="max-w-5xl mx-auto px-6 py-6 space-y-6">
        {/* Header */}
        <div className="border-b border-slate-800 pb-5">
          <h1 className="text-xl font-semibold text-slate-100 tracking-tight">
            Acerca de la Plataforma
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            GeoVigía Los Bronces · Arquitectura tecnológica, motor de inteligencia artificial, fuentes de información y créditos institucionales.
          </p>
        </div>

        {/* 5. Validación por expertos (Aviso importante destacado arriba o en orden) -> seguimos exactamente el orden 1 a 6 */}

        {/* 1. Qué hace esta plataforma & 2. Cerebro de Inteligencia Artificial */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <section className="lg:col-span-2 p-5 rounded-md bg-[#0B111B] border border-slate-800 space-y-2">
            <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
              <Satellite className="w-4 h-4 text-cyan-400 shrink-0" />
              <h2>1. Qué hace esta plataforma</h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              <strong className="text-slate-100 font-medium">GeoVigía Los Bronces</strong> es una
              plataforma de monitoreo satelital, prospectiva territorial y prevención de riesgos
              socioambientales que integra visualización geoespacial, telemetría en tiempo real y
              análisis predictivo de anomalías.
            </p>
          </section>

          <section className="p-5 rounded-md bg-[#0B111B] border border-slate-800 space-y-2">
            <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
              <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
              <h2>2. Cerebro de Inteligencia Artificial</h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              El motor analítico y de razonamiento de la plataforma es el modelo de IA{' '}
              <strong className="text-cyan-300 font-medium">Gemini de Google</strong>.
            </p>
          </section>
        </div>

        {/* 3. Herramientas conectadas */}
        <section className="p-5 rounded-md bg-[#0B111B] border border-slate-800 space-y-3">
          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
            <Layers className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2>3. Herramientas conectadas</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-md bg-[#080C12] border border-slate-800/90">
              <span className="text-slate-100 font-medium block">Google Maps Platform</span>
              <span className="text-slate-400 mt-0.5 block">Maps JavaScript API</span>
            </div>
            <div className="p-3.5 rounded-md bg-[#080C12] border border-slate-800/90">
              <span className="text-slate-100 font-medium block">Google Earth 3D</span>
              <span className="text-slate-400 mt-0.5 block">
                Visualización tridimensional de relieve y obras
              </span>
            </div>
            <div className="p-3.5 rounded-md bg-[#080C12] border border-slate-800/90">
              <span className="text-slate-100 font-medium block">Firebase</span>
              <span className="text-slate-400 mt-0.5 block">
                Autenticación y gestión de acceso
              </span>
            </div>
            <div className="p-3.5 rounded-md bg-[#080C12] border border-slate-800/90">
              <span className="text-slate-100 font-medium block">Vercel</span>
              <span className="text-slate-400 mt-0.5 block">
                Despliegue y funciones serverless
              </span>
            </div>
            <div className="p-3.5 rounded-md bg-[#080C12] border border-slate-800/90 sm:col-span-2">
              <span className="text-slate-100 font-medium block">Capas GIS interactivas</span>
              <span className="text-slate-400 mt-0.5 block">
                Polígonos sectoriales, corredores hídricos, mineroducto, zonas de influencia y buffers glaciares
              </span>
            </div>
          </div>
        </section>

        {/* 4. Fuentes de información */}
        <section className="p-5 rounded-md bg-[#0B111B] border border-slate-800 space-y-2.5">
          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
            <Database className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2>4. Fuentes de información</h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Datos satelitales y ambientales en vivo, incluyendo registros meteorológicos y de
            viento/isoterma 0°C, monitoreo de material particulado (MP10 / MP2.5 — Copernicus
            CAMS), caudal hidrológico (GloFAS) y seguimiento de sectores críticos:{' '}
            <span className="text-slate-100">
              Las Tórtolas, Mineroducto, Pérez Caldera, Botadero Donoso II y Glaciares Infiernillo
            </span>
            .
          </p>
        </section>

        {/* 5. Validación por expertos (Aviso importante) */}
        <section className="p-5 rounded-md bg-amber-950/35 border border-amber-500/50 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <h2>5. Validación por expertos (Aviso importante)</h2>
          </div>
          <p className="text-xs sm:text-sm text-amber-100/90 leading-relaxed">
            Los datos, alertas, proyecciones y análisis generados por la plataforma tienen carácter{' '}
            <strong className="text-amber-200 font-semibold">referencial</strong> y de{' '}
            <strong className="text-amber-200 font-semibold">apoyo a la toma de decisiones</strong>
            , por lo que{' '}
            <strong className="text-amber-200 font-semibold">
              siempre deben ser validados por especialistas y expertos técnicos en terreno
            </strong>{' '}
            antes de ejecutar acciones operativas.
          </p>
        </section>

        {/* 6. Diseño, Arquitectura y Créditos */}
        <section className="p-5 rounded-md bg-[#0B111B] border border-slate-800 space-y-3.5">
          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
            <Award className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2>6. Diseño, Arquitectura y Créditos</h2>
          </div>

          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            El diseño y la arquitectura fueron desarrollados por el{' '}
            <strong className="text-slate-100 font-medium">
              Laboratorio de IA y Prevención — Yo Aprendo
            </strong>{' '}
            (
            <a
              href="https://www.aprendo.website"
              target="_blank"
              rel="noopener noreferrer"
              className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 underline-offset-2 hover:underline"
            >
              aprendo.website
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            ), equipo que ha presentado ponencias internacionales en{' '}
            <span className="text-slate-100">México, Colombia y Perú</span> sobre la integración de
            prospectiva territorial, prevención de riesgos, inteligencia artificial y Google Earth.
          </p>

          <div className="p-4 rounded-md bg-[#080C12] border border-slate-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <span className="text-slate-400 font-medium uppercase tracking-wider text-[11px]">
              Dirección
            </span>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-200">
                <span className="font-medium">Eduardo Riveros Quiroz</span>
                <a
                  href="mailto:riveros@aprendo.website"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 underline-offset-2 hover:underline"
                >
                  <Mail className="w-3.5 h-3.5" />
                  riveros@aprendo.website
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-slate-200">
                <span className="font-medium">María Elena Rúa Beltrán</span>
                <a
                  href="mailto:rua@aprendo.website"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 underline-offset-2 hover:underline"
                >
                  <Mail className="w-3.5 h-3.5" />
                  rua@aprendo.website
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
