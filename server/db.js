const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const crypto = require('node:crypto');

const dbPath = path.join(__dirname, 'caletaza.db');
const db = new DatabaseSync(dbPath);

// Enable foreign keys
db.exec('PRAGMA foreign_keys = ON;');

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS caletas (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      distrito TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      estado_operativo INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS embarcaciones (
      id TEXT PRIMARY KEY,
      matricula TEXT UNIQUE NOT NULL,
      nombre TEXT NOT NULL,
      caleta_base_id TEXT REFERENCES caletas(id),
      patron_nombre TEXT NOT NULL,
      telefono_liquidacion TEXT NOT NULL,
      verificada_produce INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS especies_normativa (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre_comun TEXT NOT NULL,
      nombre_cientifico TEXT NOT NULL,
      talla_minima_cm REAL NOT NULL,
      tolerancia_juvenil_pct REAL DEFAULT 10.0,
      en_veda INTEGER DEFAULT 0,
      resolucion_ministerial TEXT,
      precio_referencia_kg REAL DEFAULT 10.0,
      icono TEXT DEFAULT '🐟'
    );

    CREATE TABLE IF NOT EXISTS lotes_captura (
      id TEXT PRIMARY KEY,
      embarcacion_id TEXT REFERENCES embarcaciones(id) NOT NULL,
      caleta_id TEXT REFERENCES caletas(id) NOT NULL,
      especie_id INTEGER REFERENCES especies_normativa(id) NOT NULL,
      peso_total_kg REAL NOT NULL CHECK (peso_total_kg > 0),
      peso_disponible_kg REAL NOT NULL,
      talla_promedio_cm REAL NOT NULL,
      temperatura_c REAL NOT NULL,
      arte_pesca TEXT NOT NULL,
      precio_kg_soles REAL NOT NULL,
      estado TEXT NOT NULL,
      motivo_bloqueo TEXT,
      operador_id TEXT NOT NULL,
      capturado_en TEXT NOT NULL,
      sincronizado_en TEXT DEFAULT (datetime('now')),
      hash_integridad TEXT UNIQUE NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ordenes_b2b (
      id TEXT PRIMARY KEY,
      codigo_orden TEXT UNIQUE NOT NULL,
      restaurante_ruc TEXT NOT NULL,
      restaurante_nombre TEXT NOT NULL,
      restaurante_correo TEXT,
      lote_id TEXT REFERENCES lotes_captura(id) NOT NULL,
      cantidad_kg REAL NOT NULL,
      precio_unitario_soles REAL NOT NULL,
      monto_total_soles REAL NOT NULL,
      comision_plataforma_soles REAL NOT NULL,
      monto_pescador_soles REAL NOT NULL,
      estado_escrow TEXT NOT NULL, -- 'PENDIENTE_PAGO', 'FONDOS_RETENIDOS', 'EN_RUTA', 'LIBERADO_PESCADOR', 'REEMBOLSADO'
      metodo_pago TEXT DEFAULT 'Culqi / Yape',
      culqi_charge_id TEXT,
      culqi_order_id TEXT,
      temperatura_recepcion_c REAL,
      creado_en TEXT DEFAULT (datetime('now')),
      actualizado_en TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS eventos_trazabilidad (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lote_id TEXT REFERENCES lotes_captura(id) NOT NULL,
      tipo_evento TEXT NOT NULL,
      actor_rol TEXT NOT NULL,
      detalle TEXT,
      hash_anterior TEXT NOT NULL,
      hash_actual TEXT NOT NULL,
      registrado_en TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS culqi_webhooks_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      evento TEXT NOT NULL,
      recurso_id TEXT,
      monto_centimos INTEGER,
      moneda TEXT,
      estado TEXT NOT NULL, -- 'PROCESADO', 'IGNORADO', 'ERROR_AUTH'
      detalle TEXT,
      payload_json TEXT NOT NULL,
      recibido_en TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS usuarios (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      nombre TEXT NOT NULL,
      rol TEXT NOT NULL,
      etiqueta TEXT NOT NULL,
      ruc TEXT,
      creado_en TEXT DEFAULT (datetime('now'))
    );
  `);

  seedInitialData();
}

function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function seedInitialData() {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM usuarios').get().c;
  if (userCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO usuarios (id, email, password, nombre, rol, etiqueta, ruc) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insertUser.run('usr-dock-01', 'operador@caletaza.pe', 'caleta2026', 'Carlos Mendoza', 'ROLE_DOCK_OPERATOR', 'Operador DPA Pucusana', null);
    insertUser.run('usr-rest-01', 'chef@lamar.pe', 'restaurante2026', 'Cebichería La Mar', 'ROLE_RESTAURANT_BUYER', 'Restaurante Miraflores', '20551234567');
    insertUser.run('usr-rest-02', 'compras@puntoazul.pe', 'restaurante2026', 'Punto Azul', 'ROLE_RESTAURANT_BUYER', 'Restaurante Surquillo', '20498765432');
    insertUser.run('usr-rest-03', 'chef@elveridico.pe', 'restaurante2026', 'El Verídico de Fidel', 'ROLE_RESTAURANT_BUYER', 'Restaurante La Victoria', '20512398765');
    insertUser.run('usr-rest-04', 'compras@central.pe', 'restaurante2026', 'Central Restaurante', 'ROLE_RESTAURANT_BUYER', 'Restaurante Barranco', '20548877665');
    insertUser.run('usr-log-01', 'reparto@caletaza.pe', 'frio2026', 'Luis Quispe', 'ROLE_LOGISTICS', 'Transportista Frío', null);
    insertUser.run('usr-admin-01', 'admin@caletaza.pe', 'admin2026', 'Frank Sinca', 'ROLE_ADMIN', 'Administrador CaletaZA', null);
  }

  // 2. Embarcaciones Artesanales (14 embarcaciones entre DPA Pucusana y DPA Chorrillos)
  const insertEmb = db.prepare(
    'INSERT OR IGNORE INTO embarcaciones (id, matricula, nombre, caleta_base_id, patron_nombre, telefono_liquidacion, verificada_produce) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const PUCUSANA = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
  const CHORRILLOS = 'c7d8e9f0-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

  const vessels = [
    ['emb-01', 'CO-45892-BM', 'E/P San Pedro II', PUCUSANA, 'Juan Carlos Quispe', '987654321', 1],
    ['emb-02', 'CO-38104-BM', 'E/P Virgen del Carmen', PUCUSANA, 'Manuel Huamán', '991234567', 1],
    ['emb-03', 'CO-51209-BM', 'E/P Estrella de Chorrillos', CHORRILLOS, 'Pedro Pablo Rojas', '945678123', 1],
    ['emb-04', 'CO-29441-BM', 'E/P Mar Brava', CHORRILLOS, 'Luis Alberto Mendoza', '976543210', 1],
    ['emb-05', 'CO-60112-BM', 'E/P Niño Jesús', PUCUSANA, 'Víctor Raúl Chávez', '984512369', 1],
    ['emb-06', 'CO-41980-BM', 'E/P Don Lucho', PUCUSANA, 'Segundo Espinoza', '993456781', 1],
    ['emb-07', 'CO-55320-BM', 'E/P Santa Rosa de Lima', PUCUSANA, 'Jorge Luis Pari', '971234890', 1],
    ['emb-08', 'CO-33815-BM', 'E/P Mi Rosita', PUCUSANA, 'Héctor Flores', '965432189', 1],
    ['emb-09', 'CO-48710-BM', 'E/P El Pescador III', PUCUSANA, 'Roberto Carlos Tito', '954321876', 1],
    ['emb-10', 'CO-59204-BM', 'E/P Virgen de Chapi', CHORRILLOS, 'César Augusto Ramos', '982345612', 1],
    ['emb-11', 'CO-36741-BM', 'E/P San José Obrero', CHORRILLOS, 'Martín Castillo', '978901234', 1],
    ['emb-12', 'CO-44019-BM', 'E/P Brisa del Sur', CHORRILLOS, 'Óscar Villegas', '961239874', 1],
    ['emb-13', 'CO-52883-BM', 'E/P Mi Guadalupe', CHORRILLOS, 'Félix Navarro', '949871235', 1],
    ['emb-14', 'CO-61405-BM', 'E/P Cruz de Chalpón', PUCUSANA, 'Miguel Ángel Paredes', '997651234', 1]
  ];

  for (const v of vessels) {
    insertEmb.run(...v);
  }

  const caletaCount = db.prepare('SELECT COUNT(*) as c FROM caletas').get().c;
  if (caletaCount > 0) return;

  // 1. Caletas
  const insertCaleta = db.prepare(
    'INSERT INTO caletas (id, nombre, distrito, lat, lng, estado_operativo) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertCaleta.run('9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', 'DPA Pucusana', 'Pucusana', -12.4819, -76.7986, 1);
  insertCaleta.run('c7d8e9f0-1a2b-4c3d-8e9f-0a1b2c3d4e5f', 'DPA Chorrillos', 'Chorrillos', -12.1656, -77.0308, 1);

  // 2. Embarcaciones ya insertadas arriba con INSERT OR IGNORE

  // 3. Especies Normativa PRODUCE
  const insertEsp = db.prepare(
    'INSERT INTO especies_normativa (nombre_comun, nombre_cientifico, talla_minima_cm, tolerancia_juvenil_pct, en_veda, resolucion_ministerial, precio_referencia_kg, icono) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertEsp.run('Bonito', 'Sarda chiliensis', 52.0, 10.0, 0, 'R.M. N° 209-2001-PE', 8.50, '🐟');
  insertEsp.run('Pejerrey', 'Odontesthes regia', 14.0, 10.0, 0, 'R.M. N° 209-2001-PE', 12.00, '🐠');
  insertEsp.run('Chita', 'Anisotremus scapularis', 24.0, 10.0, 0, 'R.M. N° 209-2001-PE', 28.00, '🐡');
  insertEsp.run('Pulpo', 'Octopus mimus', 11.0, 0.0, 0, 'R.M. N° 483-2009-PRODUCE', 32.00, '🐙');
  insertEsp.run('Lenguado', 'Paralichthys adspersus', 50.0, 10.0, 0, 'R.M. N° 209-2001-PE', 45.00, '🐟');
  insertEsp.run('Cabrilla', 'Paralabrax humeralis', 32.0, 10.0, 0, 'R.M. N° 209-2001-PE', 24.00, '🐠');
  insertEsp.run('Perico', 'Coryphaena hippurus', 70.0, 10.0, 0, 'R.M. N° 249-2011-PRODUCE', 16.50, '🐬');

  // 4. Seed 3 realistic validated lots (one >4h old to demonstrate dynamic freshness pricing!)
  const now = new Date();
  const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  const fiveHoursAgo = new Date(now.getTime() - 5 * 60 * 60 * 1000).toISOString();
  const oneHourAgo = new Date(now.getTime() - 1 * 60 * 60 * 1000).toISOString();

  const seedLots = [
    {
      id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      embarcacion_id: 'emb-01',
      caleta_id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      especie_id: 1, // Bonito
      peso_total_kg: 65.0,
      peso_disponible_kg: 65.0,
      talla_promedio_cm: 55.0,
      temperatura_c: 2.3,
      arte_pesca: 'Pinta / Anzuelo',
      precio_kg_soles: 8.50,
      estado: 'VALIDADO',
      operador_id: 'op-pucusana-01',
      capturado_en: twoHoursAgo,
      hash_integridad: '8f94e470967c893d793f7e8d5b6c4a12c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8'
    },
    {
      id: 'a12bc34d-56ef-4789-9012-3456789abcde',
      embarcacion_id: 'emb-03',
      caleta_id: 'c7d8e9f0-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
      especie_id: 3, // Chita
      peso_total_kg: 28.0,
      peso_disponible_kg: 28.0,
      talla_promedio_cm: 27.5,
      temperatura_c: 1.8,
      arte_pesca: 'Cordel Selectivo',
      precio_kg_soles: 28.00,
      estado: 'VALIDADO',
      operador_id: 'op-chorrillos-01',
      capturado_en: oneHourAgo,
      hash_integridad: sha256('a12bc34d-56ef-4789-9012-3456789abcde|emb-03|3')
    },
    {
      id: 'b23cd45e-67fa-4890-a123-456789bcdef0',
      embarcacion_id: 'emb-02',
      caleta_id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      especie_id: 2, // Pejerrey (> 4h old for dynamic pricing!)
      peso_total_kg: 40.0,
      peso_disponible_kg: 40.0,
      talla_promedio_cm: 16.0,
      temperatura_c: 2.9,
      arte_pesca: 'Red Pejerreyera',
      precio_kg_soles: 12.00,
      estado: 'VALIDADO',
      operador_id: 'op-pucusana-01',
      capturado_en: fiveHoursAgo,
      hash_integridad: sha256('b23cd45e-67fa-4890-a123-456789bcdef0|emb-02|2')
    }
  ];

  const insertLot = db.prepare(`
    INSERT INTO lotes_captura (
      id, embarcacion_id, caleta_id, especie_id, peso_total_kg, peso_disponible_kg,
      talla_promedio_cm, temperatura_c, arte_pesca, precio_kg_soles, estado,
      operador_id, capturado_en, hash_integridad
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEvent = db.prepare(`
    INSERT INTO eventos_trazabilidad (lote_id, tipo_evento, actor_rol, detalle, hash_anterior, hash_actual)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const l of seedLots) {
    insertLot.run(
      l.id, l.embarcacion_id, l.caleta_id, l.especie_id, l.peso_total_kg, l.peso_disponible_kg,
      l.talla_promedio_cm, l.temperatura_c, l.arte_pesca, l.precio_kg_soles, l.estado,
      l.operador_id, l.capturado_en, l.hash_integridad
    );
    const genesisHash = '0'.repeat(64);
    const h1 = sha256(`${l.id}|PESAJE_MUELLE|${genesisHash}`);
    insertEvent.run(l.id, 'PESAJE_MUELLE', 'DOCK_OPERATOR', `Pesaje inicial: ${l.peso_total_kg} kg, ${l.talla_promedio_cm} cm, ${l.temperatura_c}°C`, genesisHash, h1);
    const h2 = sha256(`${l.id}|VALIDADO_PRODUCE|${h1}`);
    insertEvent.run(l.id, 'VALIDADO_PRODUCE', 'SYSTEM', 'Cumple talla mínima, libre de veda y cadena de frío SANIPES (<4°C)', h1, h2);
  }
}

initDb();

module.exports = { db, sha256 };
