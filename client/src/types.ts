export interface Caleta {
  id: string;
  nombre: string;
  distrito: string;
  lat: number;
  lng: number;
  estado_operativo: number;
}

export interface Embarcacion {
  id: string;
  matricula: string;
  nombre: string;
  caleta_base_id: string;
  caleta_nombre?: string;
  patron_nombre: string;
  telefono_liquidacion: string;
  verificada_produce: number;
}

export interface EspecieNormativa {
  id: number;
  nombre_comun: string;
  nombre_cientifico: string;
  talla_minima_cm: number;
  tolerancia_juvenil_pct: number;
  en_veda: number;
  resolucion_ministerial: string;
  precio_referencia_kg: number;
  icono: string;
}

export interface LoteCaptura {
  id: string;
  embarcacion_id: string;
  embarcacion_nombre: string;
  embarcacion_matricula: string;
  patron_nombre: string;
  telefono_liquidacion: string;
  caleta_id: string;
  caleta_nombre: string;
  caleta_distrito: string;
  especie_id: number;
  especie_nombre: string;
  especie_cientifico: string;
  especie_icono: string;
  talla_minima_cm: number;
  en_veda: number;
  resolucion_ministerial: string;
  peso_total_kg: number;
  peso_disponible_kg: number;
  talla_promedio_cm: number;
  temperatura_c: number;
  arte_pesca: string;
  precio_kg_soles: number;
  precio_dinamico_soles: number;
  descuento_frescura_pct: number;
  horas_transcurridas: number;
  estado: 'VALIDADO' | 'BLOQUEADO_VEDA' | 'BLOQUEADO_TALLA' | 'BLOQUEADO_FRIO' | 'AGOTADO';
  motivo_bloqueo?: string;
  operador_id: string;
  capturado_en: string;
  sincronizado_en: string;
  hash_integridad: string;
}

export interface OfflinePendingLot {
  id: string;
  embarcacion_id: string;
  embarcacion_matricula: string;
  embarcacion_nombre: string;
  caleta_id: string;
  caleta_nombre: string;
  especie_id: number;
  especie_nombre: string;
  especie_icono: string;
  peso_total_kg: number;
  talla_promedio_cm: number;
  temperatura_c: number;
  arte_pesca: string;
  precio_kg_soles: number;
  capturado_en: string;
  local_created_at: string;
}

export interface OrdenB2B {
  id: string;
  codigo_orden: string;
  restaurante_ruc: string;
  restaurante_nombre: string;
  restaurante_correo?: string;
  lote_id: string;
  cantidad_kg: number;
  precio_unitario_soles: number;
  monto_total_soles: number;
  comision_plataforma_soles: number;
  monto_pescador_soles: number;
  estado_escrow: 'PENDIENTE_PAGO' | 'FONDOS_RETENIDOS' | 'EN_RUTA' | 'LIBERADO_PESCADOR' | 'REEMBOLSADO';
  metodo_pago: string;
  culqi_charge_id?: string;
  culqi_order_id?: string;
  temperatura_recepcion_c?: number;
  creado_en: string;
  actualizado_en: string;
  hash_integridad: string;
  especie_nombre: string;
  especie_icono: string;
  embarcacion_nombre: string;
  embarcacion_matricula: string;
  patron_nombre: string;
  telefono_liquidacion: string;
  caleta_nombre: string;
}

export interface CulqiWebhookLog {
  id: number;
  evento: string;
  recurso_id?: string;
  monto_centimos?: number;
  moneda?: string;
  estado: string;
  detalle: string;
  payload_json: string;
  recibido_en: string;
}

export interface PasaporteQRData {
  certificado_valido: boolean;
  estado_lote: string;
  motivo_bloqueo?: string;
  hash_integridad: string;
  ods_alineado: string;
  producto: {
    especie: string;
    icono: string;
    talla_promedio_cm: number;
    talla_minima_legal_cm: number;
    estado_veda: string;
  };
  origen: {
    caleta: string;
    embarcacion: string;
    patron: string;
    arte_pesca: string;
    hora_desembarque: string;
  };
  cadena_frio: {
    temperatura_muelle: string;
    temperatura_recepcion: string;
    estado: string;
  };
  destino?: {
    restaurante: string;
    estado_escrow: string;
  } | null;
  bitacora_sha256: Array<{
    id: number;
    tipo_evento: string;
    actor_rol: string;
    detalle: string;
    hash_anterior: string;
    hash_actual: string;
    registrado_en: string;
  }>;
}
