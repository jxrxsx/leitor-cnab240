// Códigos de movimento de retorno de cobrança (segmento T, posições 16-17).
//
// FEBRABAN_MOVEMENTS: tabela C044 do Layout Padrão FEBRABAN 240 V11.0 (11/09/2026).
// SICREDI_MOVEMENTS: item 7.1 do Manual CNAB 240 - Cobrança do Sicredi (v1.8, 26/09/2022).
// O manual do Sicredi mantém os mesmos códigos com pequenas diferenças (36, 61 e 91)
// e alguns códigos próprios (P1, P2, P3, P6 e 61). Para arquivos do Sicredi (banco 748)
// a tabela do Sicredi tem prioridade; para os demais bancos vale a tabela FEBRABAN.

export const FEBRABAN_MOVEMENTS = {
  '02': 'Entrada Confirmada',
  '03': 'Entrada Rejeitada',
  '04': 'Transferência de Carteira/Entrada',
  '05': 'Transferência de Carteira/Baixa',
  '06': 'Liquidação',
  '07': 'Confirmação do Recebimento da Instrução de Desconto',
  '08': 'Confirmação do Recebimento do Cancelamento do Desconto',
  '09': 'Baixa',
  '11': 'Títulos em Carteira (Em Ser)',
  '12': 'Confirmação Recebimento Instrução de Abatimento',
  '13': 'Confirmação Recebimento Instrução de Cancelamento Abatimento',
  '14': 'Confirmação Recebimento Instrução Alteração de Vencimento',
  '15': 'Franco de Pagamento',
  '17': 'Liquidação Após Baixa ou Liquidação Título Não Registrado',
  '19': 'Confirmação Recebimento Instrução de Protesto',
  '20': 'Confirmação Recebimento Instrução de Sustação/Cancelamento de Protesto',
  '23': 'Remessa a Cartório (Aponte em Cartório)',
  '24': 'Retirada de Cartório e Manutenção em Carteira',
  '25': 'Protestado e Baixado (Baixa por Ter Sido Protestado)',
  '26': 'Instrução Rejeitada',
  '27': 'Confirmação do Pedido de Alteração de Outros Dados',
  '28': 'Débito de Tarifas/Custas',
  '29': 'Ocorrências do Pagador',
  '30': 'Alteração de Dados Rejeitada',
  '33': 'Confirmação da Alteração dos Dados do Rateio de Crédito',
  '34': 'Confirmação do Cancelamento dos Dados do Rateio de Crédito',
  '35': 'Confirmação do Desagendamento do Débito Automático',
  '36': 'Confirmação de envio de e-mail/SMS',
  '37': 'Envio de e-mail/SMS rejeitado',
  '38': 'Confirmação de alteração do Prazo Limite de Recebimento',
  '39': 'Confirmação de Dispensa de Prazo Limite de Recebimento',
  '40': 'Confirmação da alteração do número do título dado pelo Beneficiário',
  '41': 'Confirmação da alteração do número controle do Participante',
  '42': 'Confirmação da alteração dos dados do Pagador',
  '43': 'Confirmação da alteração dos dados do Sacador/Avalista',
  '44': 'Título pago com cheque devolvido',
  '45': 'Título pago com cheque compensado',
  '46': 'Instrução para cancelar protesto confirmada',
  '47': 'Instrução para protesto para fins falimentares confirmada',
  '48': 'Confirmação de instrução de transferência de carteira/modalidade de cobrança',
  '49': 'Alteração de contrato de cobrança',
  '50': 'Título pago com cheque pendente de liquidação',
  '51': 'Título DDA reconhecido pelo Pagador',
  '52': 'Título DDA não reconhecido pelo Pagador',
  '53': 'Título DDA recusado pela CIP',
  '54': 'Confirmação da Instrução de Baixa de Título Negativado sem Protesto',
  '55': 'Confirmação de Pedido de Dispensa de Multa',
  '56': 'Confirmação do Pedido de Cobrança de Multa',
  '57': 'Confirmação do Pedido de Alteração de Cobrança de Juros',
  '58': 'Confirmação do Pedido de Alteração do Valor/Data de Desconto',
  '59': 'Confirmação do Pedido de Alteração do Beneficiário do Título',
  '60': 'Confirmação do Pedido de Dispensa de Juros de Mora',
  '61': 'Confirmação de Alteração do Valor Nominal do Título',
  '63': 'Título Sustado Judicialmente',
  '64': 'Confirmação de alteração do valor mínimo/percentual',
  '65': 'Confirmação de alteração do valor máximo/percentual',
  '68': 'ID do boleto para escrituração',
  '69': 'Duplicata escriturada/vinculada ao boleto',
  '70': 'Duplicata vinculada ao boleto',
  '71': 'Duplicata não escriturada',
  '72': 'Duplicata não vinculada',
  '74': 'Duplicata negociada',
  '75': 'Negociação de duplicata cancelada',
  '76': 'Escrituração/Vinculação em processamento',
  '77': 'Duplicata desvinculada ao boleto (Duplicata cancelada)',
  '78': 'Duplicata vinculada com negociação',
  '93': 'Intenção de pagamento',
  '94': 'Cancelamento de intenção de pagamento',
  '95': 'Retorno do Super Inteligente (Split Payment)',
  '96': 'Confirmação da Alteração dos Dados do Split Payment',
};

export const SICREDI_MOVEMENTS = {
  '02': 'Entrada confirmada',
  '03': 'Entrada rejeitada',
  '06': 'Liquidação',
  '07': 'Confirmação do recebimento da instrução de desconto',
  '08': 'Confirmação do recebimento do cancelamento do desconto',
  '09': 'Baixa',
  '12': 'Confirmação do recebimento instrução de abatimento',
  '13': 'Confirmação do recebimento instrução de cancelamento abatimento',
  '14': 'Confirmação do recebimento instrução alteração de vencimento',
  '17': 'Liquidação após baixa ou liquidação título não registrado',
  '19': 'Confirmação do recebimento instrução de protesto',
  '20': 'Confirmação do recebimento instrução de sustação/cancelamento de protesto',
  '23': 'Remessa a cartório (aponte em cartório)',
  '24': 'Retirada de cartório e manutenção em carteira',
  '26': 'Instrução rejeitada',
  '27': 'Confirmação do pedido de alteração de outros dados',
  '28': 'Débito de tarifas custas',
  '30': 'Alteração de dados rejeitada',
  '36': 'Baixa rejeitada',
  '51': 'Título DDA reconhecido pelo pagador',
  '52': 'Título DDA não reconhecido pelo pagador',
  '61': 'Liquidação PIX',
  '78': 'Confirmação de recebimento de pedido de negativação',
  '79': 'Confirmação de recebimento de pedido de exclusão de negativação',
  '80': 'Confirmação de entrada de negativação',
  '81': 'Entrada de negativação rejeitada',
  '82': 'Confirmação de exclusão de negativação',
  '83': 'Exclusão de Negativação rejeitada',
  '84': 'Exclusão de negativação por outros motivos',
  '85': 'Ocorrência informacional por outros motivos',
  '91': 'Intenção de pagamento',
  'P1': 'Confirmado COM QrCode',
  'P2': 'Confirmado SEM QrCode',
  'P3': 'Chave Inválida',
  'P6': 'txid em duplicidade/invalido',
};

/** Descrição do código de movimento de retorno; usa o manual do Sicredi para o banco 748. */
export function billingMovement(code, bank) {
  const key = String(code ?? '').trim().toUpperCase();
  if (!key) return null;
  const sicredi = String(bank ?? '').trim() === '748';
  const main = sicredi ? SICREDI_MOVEMENTS : FEBRABAN_MOVEMENTS;
  const alt = sicredi ? FEBRABAN_MOVEMENTS : SICREDI_MOVEMENTS;
  return { code: key, text: main[key] || alt[key] || '' };
}

/** Códigos de rejeição/invalidação (para o filtro "Com erro"). */
export function isBillingError(text) {
  return /rejeitad|inv[áa]lid|duplicidade/i.test(String(text ?? ''));
}
