/*
  Transforma um edital curto num edital do tamanho de um de verdade, com
  regras sintéticas antes e depois. As regras falam de inscrição, prova, taxa
  e vaga de propósito: assunto repetido é o que atrapalha a conferência.
*/
const REGRAS = [
  "O candidato deverá comparecer ao local de prova com antecedência mínima de 60 minutos, munido de caneta esferográfica de tinta preta.",
  "É de inteira responsabilidade do candidato acompanhar a publicação de todos os atos referentes a este certame.",
  "Não serão aceitos recursos enviados por via postal, por correio eletrônico ou fora do prazo.",
  "O pedido de atendimento especializado será analisado segundo critérios de viabilidade e de razoabilidade.",
  "A inscrição do candidato implicará o conhecimento e a aceitação das normas contidas neste edital.",
  "Durante a realização das provas não será permitida a comunicação entre os candidatos, nem o uso de calculadora.",
  "O valor pago não será devolvido em hipótese alguma, salvo em caso de cancelamento do certame por conveniência da administração.",
  "As vagas reservadas que não forem providas por falta de candidatos serão preenchidas pelos demais, observada a ordem de classificação.",
  "O candidato que deixar de apresentar documento de identidade original não poderá realizar a prova e será eliminado.",
  "Os casos omissos serão resolvidos pela comissão responsável pelo acompanhamento do certame.",
];
const regras = (capitulo, chars) => {
  const linhas = [];
  let total = 0;
  for (let i = 0; total < chars; i += 1) {
    const linha = `${capitulo + Math.floor(i / 40)}.${(i % 40) + 1}. ${REGRAS[(i * 7 + capitulo) % REGRAS.length]}`;
    linhas.push(linha);
    total += linha.length + 1;
  }
  return linhas.join("\n");
};
export const alongar = (texto, chars = 100_000) => {
  const linhas = texto.split("\n");
  return [...linhas.slice(0, 3), regras(20, chars / 2), ...linhas.slice(3), regras(60, chars / 2)].join("\n");
};
