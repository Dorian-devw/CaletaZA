const express = require('express');
const cors = require('cors');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const { db, sha256 } = require('./db');

const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Izipay API REST V4 Config (loaded from server/.env)
const izipayConfig = {
  shopId: process.env.IZIPAY_SHOP_ID || '',
  apiPassword: process.env.IZIPAY_API_PASSWORD || '',
  publicKey: process.env.IZIPAY_PUBLIC_KEY || '',
  hmacKey: process.env.IZIPAY_HMAC_KEY || '',
  endpointUrl: process.env.IZIPAY_ENDPOINT || 'https://api.micuentaweb.pe/api-payment/V4/Charge/CreatePayment'
};

function getLatestHash(loteId) {
  const row = db
    .prepare('SELECT hash_actual FROM eventos_trazabilidad WHERE lote_id = ? ORDER BY id DESC LIMIT 1')
    .get(loteId);
  return row ? row.hash_actual : '0'.repeat(64);
}

function appendTraceEvent(loteId, tipoEvento, actorRol, detalle) {
  const hashAnterior = getLatestHash(loteId);
  const timestamp = new Date().toISOString();
  const hashActual = sha256(`${loteId}|${tipoEvento}|${actorRol}|${detalle}|${timestamp}|${hashAnterior}`);
  db.prepare(`
    INSERT INTO eventos_trazabilidad (lote_id, tipo_evento, actor_rol, detalle, hash_anterior, hash_actual, registrado_en)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(loteId, tipoEvento, actorRol, detalle, hashAnterior, hashActual, timestamp);
  return hashActual;
}

function computeDynamicPricing(lot) {
  const capturedMs = new Date(lot.capturado_en).getTime();
  const hoursElapsed = Math.max(0, (Date.now() - capturedMs) / (1000 * 60 * 60));
  let discountPct = 0;
  if (hoursElapsed >= 8) {
    discountPct = 35;
  } else if (hoursElapsed >= 6) {
    discountPct = 25;
  } else if (hoursElapsed >= 4) {
    discountPct = 15;
  }
  const dynamicPrice = Number((lot.precio_kg_soles * (1 - discountPct / 100)).toFixed(2));
  return {
    horas_transcurridas: Number(hoursElapsed.toFixed(1)),
    descuento_frescura_pct: discountPct,
    precio_dinamico_soles: dynamicPrice
  };
}

// 1. Health check
app.get('/api/v1/health', (req, res) => {
  res.json({ status: 'ok', service: 'CaletaZA Core API', timestamp: new Date().toISOString() });
});

// 1.1. Role-based Authentication & Registration (SQLite backed)
app.post('/api/v1/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM usuarios WHERE lower(email) = ? AND password = ?').get(cleanEmail, password || '');
  if (!user) {
    return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  res.json({
    ok: true,
    token,
    user: {
      id: user.id,
      email: user.email,
      nombre: user.nombre,
      rol: user.rol,
      etiqueta: user.etiqueta,
      ruc: user.ruc
    }
  });
});

app.post('/api/v1/auth/register', (req, res) => {
  const { email, password, nombre, rol = 'ROLE_RESTAURANT_BUYER', ruc } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !password || !nombre) {
    return res.status(400).json({ error: 'Nombre, correo y contraseña son requeridos' });
  }
  const existing = db.prepare('SELECT id FROM usuarios WHERE lower(email) = ?').get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo' });
  }

  const allowedRoles = ['ROLE_RESTAURANT_BUYER', 'ROLE_DOCK_OPERATOR', 'ROLE_LOGISTICS'];
  const finalRol = allowedRoles.includes(rol) ? rol : 'ROLE_RESTAURANT_BUYER';
  const etiquetaMap = {
    ROLE_RESTAURANT_BUYER: 'Restaurante B2B',
    ROLE_DOCK_OPERATOR: 'Operador de Muelle',
    ROLE_LOGISTICS: 'Transportista Frío'
  };

  const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    'INSERT INTO usuarios (id, email, password, nombre, rol, etiqueta, ruc) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, cleanEmail, password, nombre.trim(), finalRol, etiquetaMap[finalRol], ruc ? String(ruc).trim() : null);

  const token = crypto.randomBytes(24).toString('hex');
  res.status(201).json({
    ok: true,
    token,
    user: {
      id,
      email: cleanEmail,
      nombre: nombre.trim(),
      rol: finalRol,
      etiqueta: etiquetaMap[finalRol],
      ruc: ruc ? String(ruc).trim() : null
    }
  });
});

// 2. Catalog & Normativa metadata
app.get('/api/v1/catalog/metadata', (req, res) => {
  const caletas = db.prepare('SELECT * FROM caletas ORDER BY nombre').all();
  const embarcaciones = db.prepare(`
    SELECT e.*, c.nombre as caleta_nombre
    FROM embarcaciones e
    LEFT JOIN caletas c ON e.caleta_base_id = c.id
    ORDER BY e.nombre
  `).all();
  const especies = db.prepare('SELECT * FROM especies_normativa ORDER BY id').all();
  res.json({ caletas, embarcaciones, especies });
});

// 3. Back-office: Update PRODUCE normativa (veda, talla mínima)
app.patch('/api/v1/normativa/especies/:id', (req, res) => {
  const { id } = req.params;
  const { en_veda, talla_minima_cm, resolucion_ministerial } = req.body;
  const existing = db.prepare('SELECT * FROM especies_normativa WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Especie no encontrada' });
  }

  const nextVeda = typeof en_veda === 'boolean' ? (en_veda ? 1 : 0) : existing.en_veda;
  const nextTalla = typeof talla_minima_cm === 'number' ? talla_minima_cm : existing.talla_minima_cm;
  const nextRes = resolucion_ministerial || existing.resolucion_ministerial;

  db.prepare(`
    UPDATE especies_normativa
    SET en_veda = ?, talla_minima_cm = ?, resolucion_ministerial = ?
    WHERE id = ?
  `).run(nextVeda, nextTalla, nextRes, id);

  const updated = db.prepare('SELECT * FROM especies_normativa WHERE id = ?').get(id);
  res.json({ ok: true, especie: updated });
});

// 4. Offline-First Sync Endpoint (RF-01, RF-03, RF-05, RF-06, RF-07)
app.post('/api/v1/lotes/sync', (req, res) => {
  const { operador_id = 'op-pucusana-01', lotes } = req.body;
  if (!Array.isArray(lotes) || lotes.length === 0) {
    return res.status(400).json({ error: 'Se requiere un arreglo de lotes' });
  }

  const results = [];

  for (const item of lotes) {
    const lotId = item.id || crypto.randomUUID();

    // Idempotency check (RF-03)
    const existing = db.prepare('SELECT * FROM lotes_captura WHERE id = ?').get(lotId);
    if (existing) {
      results.push({
        id: existing.id,
        status: 'DUPLICATE_SKIPPED',
        estado: existing.estado,
        hash_integridad: existing.hash_integridad,
        motivo_bloqueo: existing.motivo_bloqueo
      });
      continue;
    }

    // Resolve vessel by ID or matricula
    const vessel = db
      .prepare('SELECT * FROM embarcaciones WHERE id = ? OR matricula = ?')
      .get(item.embarcacion_id || '', item.embarcacion_matricula || '');
    if (!vessel) {
      results.push({ id: lotId, status: 'ERROR', error: 'Embarcación no registrada' });
      continue;
    }

    const species = db.prepare('SELECT * FROM especies_normativa WHERE id = ?').get(item.especie_id);
    if (!species) {
      results.push({ id: lotId, status: 'ERROR', error: 'Especie no registrada' });
      continue;
    }

    const caletaId = item.caleta_id || vessel.caleta_base_id;
    const pesoKg = Number(item.peso_total_kg);
    const tallaCm = Number(item.talla_promedio_cm);
    const tempC = Number(item.temperatura_c);
    const artePesca = item.arte_pesca || 'Pinta / Anzuelo';
    const precioKg = Number(item.precio_kg_soles || species.precio_referencia_kg);
    const capturadoEn = item.capturado_en || new Date().toISOString();

    // PRODUCE & SANIPES Rules Engine
    let estado = 'VALIDADO';
    let motivoBloqueo = null;

    if (species.en_veda === 1) {
      estado = 'BLOQUEADO_VEDA';
      motivoBloqueo = `Especie ${species.nombre_comun} se encuentra en VEDA OFICIAL (${species.resolucion_ministerial}).`;
    } else if (tallaCm < species.talla_minima_cm) {
      estado = 'BLOQUEADO_TALLA';
      motivoBloqueo = `Talla promedio (${tallaCm} cm) menor a la talla mínima legal de ${species.talla_minima_cm} cm (${species.resolucion_ministerial}).`;
    } else if (tempC > 4.0) {
      estado = 'BLOQUEADO_FRIO';
      motivoBloqueo = `Temperatura (${tempC} °C) excede el límite sanitario SANIPES (<= 4.0 °C).`;
    }

    const hashIntegridad = sha256(`${lotId}|${vessel.matricula}|${species.id}|${pesoKg}|${capturadoEn}`);

    db.prepare(`
      INSERT INTO lotes_captura (
        id, embarcacion_id, caleta_id, especie_id, peso_total_kg, peso_disponible_kg,
        talla_promedio_cm, temperatura_c, arte_pesca, precio_kg_soles, estado,
        motivo_bloqueo, operador_id, capturado_en, hash_integridad
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      lotId,
      vessel.id,
      caletaId,
      species.id,
      pesoKg,
      estado === 'VALIDADO' ? pesoKg : 0,
      tallaCm,
      tempC,
      artePesca,
      precioKg,
      estado,
      motivoBloqueo,
      operador_id,
      capturadoEn,
      hashIntegridad
    );

    appendTraceEvent(
      lotId,
      'PESAJE_MUELLE',
      'DOCK_OPERATOR',
      `Pesaje en muelle: ${pesoKg} kg de ${species.nombre_comun}, talla ${tallaCm} cm, temp ${tempC}°C`
    );

    if (estado === 'VALIDADO') {
      appendTraceEvent(
        lotId,
        'VALIDADO_PRODUCE',
        'SYSTEM',
        `Aprobado: cumple talla mínima (>= ${species.talla_minima_cm} cm), libre de veda y cadena de frío (< 4.0°C)`
      );
    } else {
      appendTraceEvent(lotId, estado, 'SYSTEM', motivoBloqueo);
    }

    results.push({
      id: lotId,
      status: 'SYNCED',
      estado,
      motivo_bloqueo: motivoBloqueo,
      hash_integridad: hashIntegridad,
      pasaporte_url: `/trazabilidad/${hashIntegridad}`
    });
  }

  res.json({ ok: true, synced_count: results.length, results });
});

// 5. List lots for Marketplace & Dock History
app.get('/api/v1/lotes', (req, res) => {
  const { estado } = req.query;
  let query = `
    SELECT
      l.*,
      e.nombre as embarcacion_nombre,
      e.matricula as embarcacion_matricula,
      e.patron_nombre,
      e.telefono_liquidacion,
      c.nombre as caleta_nombre,
      c.distrito as caleta_distrito,
      sp.nombre_comun as especie_nombre,
      sp.nombre_cientifico as especie_cientifico,
      sp.talla_minima_cm,
      sp.en_veda,
      sp.resolucion_ministerial,
      sp.icono as especie_icono
    FROM lotes_captura l
    JOIN embarcaciones e ON l.embarcacion_id = e.id
    JOIN caletas c ON l.caleta_id = c.id
    JOIN especies_normativa sp ON l.especie_id = sp.id
  `;
  const params = [];
  if (estado) {
    query += ' WHERE l.estado = ?';
    params.push(estado);
  }
  query += ' ORDER BY l.capturado_en DESC';

  const rows = db.prepare(query).all(...params);
  const enriched = rows.map((row) => ({
    ...row,
    ...computeDynamicPricing(row)
  }));
  res.json({ lotes: enriched });
});

// 6. Create B2B Order (with Optimistic Stock Check & Escrow)
app.post('/api/v1/ordenes', (req, res) => {
  const {
    lote_id,
    cantidad_kg,
    restaurante_ruc = '20551234567',
    restaurante_nombre = 'Cebichería La Mar Lima',
    restaurante_correo = 'compras@lamar.pe',
    metodo_pago = 'Culqi / Yape',
    pago_inmediato = true
  } = req.body;

  const qty = Number(cantidad_kg);
  if (!lote_id || !qty || qty <= 0) {
    return res.status(400).json({ error: 'lote_id y cantidad_kg válido son requeridos' });
  }

  try {
    db.exec('BEGIN IMMEDIATE');
    const lot = db.prepare('SELECT * FROM lotes_captura WHERE id = ?').get(lote_id);
    if (!lot) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'Lote no encontrado' });
    }
    if (lot.estado !== 'VALIDADO') {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: `El lote no está disponible para venta (estado: ${lot.estado})` });
    }
    if (lot.peso_disponible_kg < qty) {
      db.exec('ROLLBACK');
      return res.status(409).json({
        error: `Stock insuficiente. Disponible: ${lot.peso_disponible_kg} kg, solicitado: ${qty} kg`
      });
    }

    const pricing = computeDynamicPricing(lot);
    const unitPrice = pricing.precio_dinamico_soles;
    const totalSoles = Number((qty * unitPrice).toFixed(2));
    const comisionSoles = Number((totalSoles * 0.08).toFixed(2));
    const pescadorSoles = Number((totalSoles - comisionSoles).toFixed(2));

    const newAvailable = Number((lot.peso_disponible_kg - qty).toFixed(2));
    const newLotState = newAvailable <= 0 ? 'AGOTADO' : 'VALIDADO';

    db.prepare('UPDATE lotes_captura SET peso_disponible_kg = ?, estado = ? WHERE id = ?').run(
      newAvailable,
      newLotState,
      lot.id
    );

    const ordenId = crypto.randomUUID();
    const countRow = db.prepare('SELECT COUNT(*) as c FROM ordenes_b2b').get();
    const codigoOrden = `ORD-${1001 + countRow.c}`;
    const estadoEscrow = pago_inmediato ? 'FONDOS_RETENIDOS' : 'PENDIENTE_PAGO';
    const culqiOrderId = `ord_live_${codigoOrden.toLowerCase()}`;

    db.prepare(`
      INSERT INTO ordenes_b2b (
        id, codigo_orden, restaurante_ruc, restaurante_nombre, restaurante_correo,
        lote_id, cantidad_kg, precio_unitario_soles, monto_total_soles,
        comision_plataforma_soles, monto_pescador_soles, estado_escrow,
        metodo_pago, culqi_order_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      ordenId,
      codigoOrden,
      restaurante_ruc,
      restaurante_nombre,
      restaurante_correo,
      lot.id,
      qty,
      unitPrice,
      totalSoles,
      comisionSoles,
      pescadorSoles,
      estadoEscrow,
      metodo_pago,
      culqiOrderId
    );

    if (pago_inmediato) {
      appendTraceEvent(
        lot.id,
        'ESCROW_RETENIDO',
        'RESTAURANT_BUYER',
        `Orden ${codigoOrden} (${restaurante_nombre}): S/ ${totalSoles.toFixed(2)} retenidos en custodia Escrow vía ${metodo_pago}`
      );
    }

    db.exec('COMMIT');

    const created = db.prepare('SELECT * FROM ordenes_b2b WHERE id = ?').get(ordenId);
    res.status(201).json({ ok: true, orden: created });
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch (_) {}
    res.status(500).json({ error: err.message });
  }
});

// 7. List B2B Orders
app.get('/api/v1/ordenes', (req, res) => {
  const rows = db.prepare(`
    SELECT
      o.*,
      l.hash_integridad,
      l.temperatura_c as temperatura_origen_c,
      l.talla_promedio_cm,
      l.arte_pesca,
      l.capturado_en,
      sp.nombre_comun as especie_nombre,
      sp.icono as especie_icono,
      e.nombre as embarcacion_nombre,
      e.matricula as embarcacion_matricula,
      e.patron_nombre,
      e.telefono_liquidacion,
      c.nombre as caleta_nombre
    FROM ordenes_b2b o
    JOIN lotes_captura l ON o.lote_id = l.id
    JOIN especies_normativa sp ON l.especie_id = sp.id
    JOIN embarcaciones e ON l.embarcacion_id = e.id
    JOIN caletas c ON l.caleta_id = c.id
    ORDER BY o.creado_en DESC
  `).all();
  res.json({ ordenes: rows });
});

// 8. Logistics QR Scan & Escrow Release (RF-12)
app.post('/api/v1/logistica/escanear', (req, res) => {
  const { orden_id, hash_lote, tipo_evento, temperatura_recepcion_c } = req.body;

  if (!orden_id || !tipo_evento) {
    return res.status(400).json({ error: 'orden_id y tipo_evento son requeridos' });
  }

  const orden = db.prepare(`
    SELECT o.*, l.hash_integridad, e.patron_nombre, e.telefono_liquidacion
    FROM ordenes_b2b o
    JOIN lotes_captura l ON o.lote_id = l.id
    JOIN embarcaciones e ON l.embarcacion_id = e.id
    WHERE o.id = ? OR o.codigo_orden = ?
  `).get(orden_id, orden_id);

  if (!orden) {
    return res.status(404).json({ error: 'Orden no encontrada' });
  }

  if (hash_lote && hash_lote !== orden.hash_integridad && !orden.hash_integridad.startsWith(hash_lote)) {
    return res.status(400).json({ error: 'El código QR escaneado no corresponde al lote de esta orden' });
  }

  if (tipo_evento === 'RECOGIDO_FRIO') {
    if (orden.estado_escrow === 'PENDIENTE_PAGO') {
      return res.status(409).json({ error: 'El pedido aún está pendiente de pago en Escrow (Culqi)' });
    }
    db.prepare("UPDATE ordenes_b2b SET estado_escrow = 'EN_RUTA', actualizado_en = datetime('now') WHERE id = ?").run(
      orden.id
    );
    const hash = appendTraceEvent(
      orden.lote_id,
      'RECOGIDO_FRIO',
      'LOGISTICS',
      `Orden ${orden.codigo_orden} recogida en jaba isotérmica para despacho a ${orden.restaurante_nombre}`
    );
    return res.json({
      ok: true,
      estado_escrow: 'EN_RUTA',
      hash_actual: hash,
      mensaje: `Lote recogido en muelle. Orden ${orden.codigo_orden} en ruta.`
    });
  }

  if (tipo_evento === 'ENTREGADO_CHEF') {
    const temp = Number(temperatura_recepcion_c ?? 3.1);
    db.prepare(`
      UPDATE ordenes_b2b
      SET estado_escrow = 'LIBERADO_PESCADOR', temperatura_recepcion_c = ?, actualizado_en = datetime('now')
      WHERE id = ?
    `).run(temp, orden.id);

    const hashEntrega = appendTraceEvent(
      orden.lote_id,
      'ENTREGADO_CHEF',
      'LOGISTICS',
      `Entregado en ${orden.restaurante_nombre} a ${temp} °C. Escrow liberado: S/ ${orden.monto_pescador_soles.toFixed(2)} (92%) a ${orden.patron_nombre} (Yape/Plin ${orden.telefono_liquidacion})`
    );

    return res.json({
      ok: true,
      estado_escrow: 'LIBERADO_PESCADOR',
      temperatura_recepcion_c: temp,
      liquidacion: {
        pescador: orden.patron_nombre,
        telefono_yape_plin: orden.telefono_liquidacion,
        monto_pescador_soles: orden.monto_pescador_soles,
        comision_caletaza_soles: orden.comision_plataforma_soles
      },
      hash_actual: hashEntrega,
      mensaje: `Entrega confirmada. S/ ${orden.monto_pescador_soles.toFixed(2)} transferidos al pescador.`
    });
  }

  res.status(400).json({ error: 'tipo_evento debe ser RECOGIDO_FRIO o ENTREGADO_CHEF' });
});

// 9. Public QR Passport Endpoint (RF-14)
app.get('/api/v1/public/pasaporte/:hash', (req, res) => {
  const { hash } = req.params;
  const lot = db.prepare(`
    SELECT
      l.*,
      e.nombre as embarcacion_nombre,
      e.matricula as embarcacion_matricula,
      e.patron_nombre,
      c.nombre as caleta_nombre,
      c.distrito as caleta_distrito,
      sp.nombre_comun as especie_nombre,
      sp.nombre_cientifico as especie_cientifico,
      sp.talla_minima_cm,
      sp.en_veda,
      sp.resolucion_ministerial,
      sp.icono as especie_icono
    FROM lotes_captura l
    JOIN embarcaciones e ON l.embarcacion_id = e.id
    JOIN caletas c ON l.caleta_id = c.id
    JOIN especies_normativa sp ON l.especie_id = sp.id
    WHERE l.hash_integridad = ? OR l.hash_integridad LIKE ?
  `).get(hash, `${hash}%`);

  if (!lot) {
    return res.status(404).json({ error: 'Pasaporte QR no encontrado' });
  }

  const eventos = db
    .prepare('SELECT * FROM eventos_trazabilidad WHERE lote_id = ? ORDER BY id ASC')
    .all(lot.id);

  const latestOrder = db
    .prepare('SELECT temperatura_recepcion_c, restaurante_nombre, estado_escrow FROM ordenes_b2b WHERE lote_id = ? ORDER BY creado_en DESC LIMIT 1')
    .get(lot.id);

  const tempDisplay = latestOrder?.temperatura_recepcion_c ?? lot.temperatura_c;

  res.json({
    certificado_valido: lot.estado === 'VALIDADO' || lot.estado === 'AGOTADO',
    estado_lote: lot.estado,
    motivo_bloqueo: lot.motivo_bloqueo,
    hash_integridad: lot.hash_integridad,
    ods_alineado: 'ODS 14 - Vida Submarina (Metas 14.4 y 14.b)',
    producto: {
      especie: `${lot.especie_nombre} (${lot.especie_cientifico})`,
      icono: lot.especie_icono,
      talla_promedio_cm: lot.talla_promedio_cm,
      talla_minima_legal_cm: lot.talla_minima_cm,
      estado_veda: lot.en_veda ? `EN VEDA (${lot.resolucion_ministerial})` : `LIBRE DE VEDA (${lot.resolucion_ministerial})`
    },
    origen: {
      caleta: `${lot.caleta_nombre}, Lima`,
      embarcacion: `${lot.embarcacion_nombre} (${lot.embarcacion_matricula})`,
      patron: lot.patron_nombre,
      arte_pesca: `${lot.arte_pesca} (Selectivo de bajo impacto)`,
      hora_desembarque: lot.capturado_en
    },
    cadena_frio: {
      temperatura_muelle: `${lot.temperatura_c} °C`,
      temperatura_recepcion: `${tempDisplay} °C`,
      estado: tempDisplay <= 4.0 ? 'Óptima (< 4.0 °C)' : 'Alerta Térmica (> 4.0 °C)'
    },
    destino: latestOrder ? {
      restaurante: latestOrder.restaurante_nombre,
      estado_escrow: latestOrder.estado_escrow
    } : null,
    bitacora_sha256: eventos
  });
});

// 10. Izipay API REST V4 & IPN Webhook Integration
app.get('/api/v1/izipay/status', (req, res) => {
  const configured = Boolean(izipayConfig.shopId && izipayConfig.apiPassword && izipayConfig.publicKey);
  const mode = izipayConfig.apiPassword.startsWith('testpassword_') ? 'TEST' : 'PROD';
  res.json({
    configured,
    mode,
    ipn_path: '/api/v1/webhooks/izipay'
  });
});

app.get('/api/v1/webhooks/izipay/logs', (req, res) => {
  const logs = db.prepare('SELECT * FROM culqi_webhooks_log ORDER BY id DESC LIMIT 30').all();
  res.json({ logs });
});

app.post('/api/v1/izipay/create-payment', async (req, res) => {
  const { orden_id } = req.body;
  const orden = db.prepare('SELECT * FROM ordenes_b2b WHERE id = ? OR codigo_orden = ?').get(orden_id, orden_id);
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });

  if (!izipayConfig.shopId || !izipayConfig.apiPassword || !izipayConfig.publicKey) {
    return res.status(400).json({
      error: 'Configura tu Identificador de tienda, Contraseña API REST y Clave Pública de Izipay en la pestaña Pasarela & Normativa.'
    });
  }

  const amountCentimos = Math.round(orden.monto_total_soles * 100);
  const auth = Buffer.from(`${izipayConfig.shopId}:${izipayConfig.apiPassword}`).toString('base64');

  try {
    const iziRes = await fetch(izipayConfig.endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`
      },
      body: JSON.stringify({
        amount: amountCentimos,
        currency: 'PEN',
        orderId: orden.codigo_orden,
        customer: {
          email: orden.restaurante_correo || 'compras@lamar.pe'
        }
      })
    });

    const data = await iziRes.json();
    if (!iziRes.ok || data.status !== 'SUCCESS' || !data.answer?.formToken) {
      return res.status(400).json({
        error: data.answer?.errorMessage || data.answer?.detailedErrorMessage || 'Error generando formToken en Izipay'
      });
    }

    res.json({
      ok: true,
      formToken: data.answer.formToken,
      publicKey: izipayConfig.publicKey,
      codigo_orden: orden.codigo_orden
    });
  } catch (err) {
    res.status(500).json({ error: `Error conectando con Izipay: ${err.message}` });
  }
});

function handleIzipayAnswer(krAnswerRaw, krHash, source) {
  if (izipayConfig.hmacKey && krHash) {
    const expectedHash = crypto.createHmac('sha256', izipayConfig.hmacKey).update(krAnswerRaw).digest('hex');
    if (expectedHash !== krHash) {
      db.prepare(`
        INSERT INTO culqi_webhooks_log (evento, estado, detalle, payload_json)
        VALUES ('izipay.ipn', 'ERROR_AUTH', 'Firma HMAC-SHA256 de Izipay inválida', ?)
      `).run(krAnswerRaw);
      return { ok: false, error: 'Firma HMAC inválida' };
    }
  }

  let answer;
  try {
    answer = typeof krAnswerRaw === 'string' ? JSON.parse(krAnswerRaw) : krAnswerRaw;
  } catch (_) {
    return { ok: false, error: 'kr-answer JSON inválido' };
  }

  const orderIdCode = answer?.orderDetails?.orderId;
  const orderStatus = answer?.orderStatus;
  const txUuid = answer?.transactions?.[0]?.uuid || null;
  const amountCentimos = answer?.orderDetails?.orderTotalAmount || null;

  const targetOrder = orderIdCode
    ? db.prepare('SELECT * FROM ordenes_b2b WHERE codigo_orden = ? OR id = ?').get(orderIdCode, orderIdCode)
    : db.prepare("SELECT * FROM ordenes_b2b WHERE estado_escrow = 'PENDIENTE_PAGO' ORDER BY creado_en DESC LIMIT 1").get();

  let logEstado = 'PROCESADO';
  let detalle = `Izipay (${source}): orderStatus=${orderStatus}`;

  if (orderStatus === 'PAID' && targetOrder) {
    db.prepare(`
      UPDATE ordenes_b2b
      SET estado_escrow = 'FONDOS_RETENIDOS', metodo_pago = 'Izipay (Yape / Tarjeta)', culqi_charge_id = ?, actualizado_en = datetime('now')
      WHERE id = ?
    `).run(txUuid || `izi_${Date.now()}`, targetOrder.id);

    appendTraceEvent(
      targetOrder.lote_id,
      'IZIPAY_ESCROW_RETENIDO',
      'IZIPAY_GATEWAY',
      `Pago Izipay confirmado (${txUuid || 'N/A'}) para ${targetOrder.codigo_orden}. Fondos retenidos en Escrow.`
    );
    detalle = `Orden ${targetOrder.codigo_orden} confirmada vía Izipay (${source}) -> FONDOS_RETENIDOS.`;
  } else if (!targetOrder) {
    logEstado = 'IGNORADO';
  }

  db.prepare(`
    INSERT INTO culqi_webhooks_log (evento, recurso_id, monto_centimos, moneda, estado, detalle, payload_json)
    VALUES (?, ?, ?, 'PEN', ?, ?, ?)
  `).run(`izipay.${orderStatus || 'event'}`, txUuid, amountCentimos, logEstado, detalle, JSON.stringify(answer));

  return { ok: true, logEstado, detalle, orderStatus, orden_actualizada: targetOrder?.codigo_orden || null };
}

app.post('/api/v1/izipay/validate-payment', (req, res) => {
  const { krAnswer, krHash } = req.body;
  const result = handleIzipayAnswer(krAnswer, krHash, 'Formulario Incrustado');
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/v1/webhooks/izipay', express.urlencoded({ extended: true }), (req, res) => {
  const krAnswer = req.body['kr-answer'] || req.body.krAnswer || JSON.stringify(req.body);
  const krHash = req.body['kr-hash'] || req.body.krHash || '';
  const result = handleIzipayAnswer(krAnswer, krHash, 'IPN Webhook');
  if (!result.ok) return res.status(401).json(result);
  res.status(200).send('OK');
});

// Serve built frontend in production if client/dist exists
const distPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(distPath, 'index.html'));
    }
    next();
  });
}

app.listen(PORT, () => {
  console.log(`CaletaZA Backend running on http://localhost:${PORT}`);
});
