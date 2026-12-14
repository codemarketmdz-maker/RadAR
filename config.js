/* RadAR · configuración */
window.CM_CFG = {
  brand: 'CodeMarket',
  proxy: 'https://tiempomdz-licencias.codemarketmdz.workers.dev/',   // PEGÁ ACÁ la URL del Worker NUEVO, ej. https://radar-api.TU-CUENTA.workers.dev
  waNumber: '5492615117220',
  mpLinks: { basic: '', pro: '' },
  prices: { basic: '', pro: '' },
  limits: {
    basic: { fincas: 2, forecastDays: 5, frost: false, hail: false, approach: false },
    pro: { fincas: 20, forecastDays: 14, frost: true, hail: true, approach: true }
  }
};
