/* RadAR · configuración */
window.CM_CFG = {
  brand: 'CodeMarket',
  proxy: 'https://radar-api.codemarketmdz.workers.dev',   // PEGÁ ACÁ la URL del Worker NUEVO, ej. https://radar-api.TU-CUENTA.workers.dev
  visitasUrl: 'https://tiempo-visitas.codemarketmdz.workers.dev',   // URL del Worker de visitas (tiempo-visitas), ej. https://tiempo-visitas.TU-CUENTA.workers.dev
  waNumber: '5492615117220',
  mpLinks: { basic: '', pro: '' },
  prices: { basic: '', pro: '' },
  // Departamentos de la Básica, además de Mendoza Capital y Todo el país (cambialos acá)
  basicDeps: ['Godoy Cruz', 'Guaymallén', 'Las Heras'],
  limits: {
    basic: { fincas: 2, forecastDays: 1, frost: false, hail: false, approach: false },
    pro: { fincas: 20, forecastDays: 14, frost: true, hail: true, approach: true }
  }
};
