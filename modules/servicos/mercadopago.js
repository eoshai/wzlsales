// modules/servicos/mercadopago.js
// Chamadas à API do Mercado Pago.
const http = require('../nucleo/http');
const { dataBrasilia } = require('../nucleo/tempo');

const MP_TOKEN = process.env.MP_TOKEN || '';
const MP_API   = 'https://api.mercadopago.com';

/** Chamada à API do Mercado Pago. Erros trazem a resposta em e.response.data. */
function mpRequest(method, url, data) {
  return http.pedir(MP_API + url, {
    method,
    json: data,
    timeout: 15_000,
    headers: {
      Authorization:       `Bearer ${MP_TOKEN}`,
      'X-Idempotency-Key': `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    },
  });
}

async function criarCobrancaPix(reg) {
  const res = await mpRequest('POST', '/v1/payments', {
    transaction_amount: reg.valorFinal,
    description:        reg.produto.nome,
    payment_method_id:  'pix',
    date_of_expiration: dataBrasilia(reg.expiraEm),
    external_reference: reg.canalId,
    payer:              { email: `${reg.userId}@discord.com` },
  });
  if (!res.id) throw new Error(JSON.stringify(res));
  const poi = res.point_of_interaction?.transaction_data || {};
  return { payment_id: String(res.id), pix_copia_cola: poi.qr_code, qr_code_b64: poi.qr_code_base64 };
}

const consultarPagamento = async id => (await mpRequest('GET', `/v1/payments/${id}`)).status || 'unknown';
const cancelarPagamentoMP = id => mpRequest('PUT', `/v1/payments/${id}`, { status: 'cancelled' });
const reembolsarMP = id => mpRequest('POST', `/v1/payments/${id}/refunds`, {});

/** Pagamentos com este status atualizados nos últimos 7 dias (até 100). */
const pagamentosAtualizados = status => mpRequest('GET', '/v1/payments/search?sort=date_last_updated&criteria=desc' +
  `&range=date_last_updated&begin_date=NOW-7DAYS&end_date=NOW&status=${status}&limit=100`);

module.exports = {
  MP_TOKEN, criarCobrancaPix, consultarPagamento, cancelarPagamentoMP, reembolsarMP, pagamentosAtualizados,
};
