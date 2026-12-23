import { useEffect } from 'react';
import {
  AlertTriangle,
  Award,
  Cpu,
  Database,
  ExternalLink,
  Layers,
  Mail,
  Satellite,
  X,
} from 'lucide-react';

interface AboutPlatformModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AboutPlatformModal({ isOpen, onClose }: AboutPlatformModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-platform-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-lg bg-[#0B111B] border border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 bg-[#080C12]">
          <div>
            <h2
              id="about-platform-title"
              className="text-base font-semibold text-slate-100 tracking-tight"
            >
              Acerca de la Plataforma
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              GeoVigía Los Bronces · Arquitectura, fuentes de datos y créditos técnicos
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana Acerca de la Plataforma"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs text-slate-300 leading-relaxed">
          {/* 1. Qué hace esta plataforma */}
          <section className="space-y-1.5">
            <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
              <Satellite className="w-4 h-4 text-cyan-400 shrink-0" />
              <h3>1. Qué hace esta plataforma</h3>
            </div>
            <p className="text-slate-300 pl-6">
              <strong className="text-slate-100 font-medium">GeoVigía Los Bronces</strong> es una
              plataforma de monitoreo satelital, prospectiva territorial y prevención de riesgos
              socioambientales que integra visualización geoespacial, telemetría en tiempo real y
              análisis predictivo de anomalías.
            </p>
          </section>

          {/* 2. Cerebro de Inteligencia Artificial */}
          <section className="space-y-1.5 pt-4 border-t border-slate-800/80">
            <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
              <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
              <h3>2. Cerebro de Inteligencia Artificial</h3>
            </div>
            <p className="text-slate-300 pl-6">
              El motor analítico y de razonamiento de la plataforma es el modelo de IA{' '}
              <strong className="text-slate-100 font-medium">Gemini de Google</strong>.
            </p>
          </section>

          {/* 3. Herramientas conectadas */}
          <section className="space-y-2 pt-4 border-t border-slate-800/80">
            <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
              <Layers className="w-4 h-4 text-cyan-400 shrink-0" />
              <h3>3. Herramientas conectadas</h3>
            </div>
            <ul className="pl-6 grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-300">
              <li className="p-2.5 rounded-md bg-[#080C12] border border-slate-800/90">
                <span className="text-slate-100 font-medium block">Google Maps Platform</span>
                <span className="text-[11px] text-slate-400">Maps JavaScript API</span>
              </li>
              <li className="p-2.5 rounded-md bg-[#080C12] border border-slate-800/90">
                <span className="text-slate-100 font-medium block">Google Earth 3D</span>
                <span className="text-[11px] text-slate-400">Inspección tridimensional de terreno</span>
              </li>
              <li className="p-2.5 rounded-md bg-[#080C12] border border-slate-800/90">
                <span className="text-slate-100 font-medium block">Firebase</span>
                <span className="text-[11px] text-slate-400">Autenticación y gestión de acceso</span>
              </li>
              <li className="p-2.5 rounded-md bg-[#080C12] border border-slate-800/90">
                <span className="text-slate-100 font-medium block">Vercel</span>
                <span className="text-[11px] text-slate-400">Despliegue y funciones serverless</span>
              </li>
              <li className="p-2.5 rounded-md bg-[#080C12] border border-slate-800/90 sm:col-span-2">
                <span className="text-slate-100 font-medium block">Capas GIS interactivas</span>
                <span className="text-[11px] text-slate-400">
                  Delimitación de polígonos, corredores hídricos, mineroducto, zonas de influencia y buffers glaciares
                </span>
              </li>
            </ul>
          </section>

          {/* 4. Fuentes de información */}
          <section className="space-y-1.5 pt-4 border-t border-slate-800/80">
            <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
              <Database className="w-4 h-4 text-cyan-400 shrink-0" />
              <h3>4. Fuentes de información</h3>
            </div>
            <p className="text-slate-300 pl-6">
              Datos satelitales y ambientales en vivo, incluyendo registros meteorológicos y de
              viento/isoterma 0°C, monitoreo de material particulado (MP10 / MP2.5 — Copernicus
              CAMS), caudal hidrológico (GloFAS) y seguimiento de sectores críticos:{' '}
              <span className="text-slate-200">
                Las Tórtolas, Mineroducto, Pérez Caldera, Botadero Donoso II y Glaciares
                Infiernillo
              </span>
              .
            </p>
          </section>

          {/* 5. Validación por expertos (Aviso importante) */}
          <section className="p-4 rounded-md bg-amber-950/35 border border-amber-500/45 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <h3>5. Validación por expertos (Aviso importante)</h3>
            </div>
            <p className="text-amber-100/90 pl-6">
              Los datos, alertas, proyecciones y análisis generados por esta plataforma tienen
              carácter <strong className="text-amber-200 font-semibold">referencial</strong> y de{' '}
              <strong className="text-amber-200 font-semibold">
                apoyo a la toma de decisiones
              </strong>
              , por lo que{' '}
              <strong className="text-amber-200 font-semibold">
                siempre deben ser validados por especialistas y expertos técnicos en terreno
              </strong>{' '}
              antes de ejecutar acciones operativas.
            </p>
          </section>

          {/* 6. Diseño, Arquitectura y Créditos */}
          <section className="space-y-2 pt-4 border-t border-slate-800/80">
            <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
              <Award className="w-4 h-4 text-cyan-400 shrink-0" />
              <h3>6. Diseño, Arquitectura y Créditos</h3>
            </div>
            <div className="pl-6 space-y-2.5">
              <p className="text-slate-300">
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
                  <ExternalLink className="w-3 h-3" />
                </a>
                ), equipo que ha presentado ponencias internacionales en{' '}
                <span className="text-slate-100">México, Colombia y Perú</span> sobre la
                integración de prospectiva territorial, prevención de riesgos, inteligencia
                artificial y Google Earth.
              </p>

              <div className="p-3 rounded-md bg-[#080C12] border border-slate-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-slate-400 font-medium">Dirección:</span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span className="text-slate-200">
                    Eduardo Riveros Quiroz{' '}
                    <a
                      href="mailto:riveros@aprendo.website"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 underline-offset-2 hover:underline"
                    >
                      <Mail className="w-3 h-3" />
                      riveros@aprendo.website
                    </a>
                  </span>
                  <span className="text-slate-200">
                    María Elena Rúa Beltrán{' '}
                    <a
                      href="mailto:rua@aprendo.website"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 underline-offset-2 hover:underline"
                    >
                      <Mail className="w-3 h-3" />
                      rua@aprendo.website
                    </a>
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer action */}
        <div className="shrink-0 px-6 py-3 border-t border-slate-800 bg-[#080C12] flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
