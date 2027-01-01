/*
  Editais SINTÉTICOS (órgãos fictícios) com saídas plausíveis do modelo:
  citação completa e literal, paráfrase curta. B imita texto copiado de PDF,
  com frase quebrada no meio da linha.
*/
const it=(texto,fonte_trecho)=>({texto,fonte_trecho,pagina:null});
const pz=(rotulo,data,fonte_trecho)=>({rotulo,data,fonte_trecho,pagina:null});
const ck=(titulo,detalhe,fonte_trecho)=>({titulo,detalhe,fonte_trecho,pagina:null});
export const A = `PREFEITURA MUNICIPAL DE SÃO BENTO
EDITAL DE CONCURSO PÚBLICO Nº 01/2027
A Prefeitura Municipal de São Bento torna pública a realização de concurso público para provimento de 50 (cinquenta) vagas para o cargo de Agente de Trânsito.
1.1 As inscrições serão realizadas exclusivamente pela internet, no período de 10 de janeiro de 2027 a 05 de fevereiro de 2027.
1.2 O valor da taxa de inscrição é de R$ 85,00 (oitenta e cinco reais).
1.3 O pagamento da taxa deverá ser efetuado até o dia 08 de fevereiro de 2027.
2.1 São requisitos para investidura no cargo: ensino médio completo e Carteira Nacional de Habilitação categoria AB.
2.2 A remuneração inicial é de R$ 3.200,00 para jornada de 40 horas semanais.
3.1 A prova objetiva será aplicada em 21 de março de 2027, no turno da manhã.
4.1 No ato da posse, o candidato deverá apresentar documento de identidade, CPF, título de eleitor e comprovante de residência.`;
export const aOut={encontrado:true,orgao:"Prefeitura Municipal de São Bento",cargo:"Agente de Trânsito",vagas:"50 vagas",remuneracao:"R$ 3.200,00",taxa_inscricao:"R$ 85,00",escolaridade:"Ensino médio completo",cnh:"Categoria AB",
resumo_simples:"A Prefeitura de São Bento abriu concurso com 50 vagas para Agente de Trânsito. Inscrições de 10/01/2027 a 05/02/2027, com taxa de R$ 85,00.",
prazos:[pz("Período de inscrição","10/01/2027 a 05/02/2027","As inscrições serão realizadas exclusivamente pela internet, no período de 10 de janeiro de 2027 a 05 de fevereiro de 2027."),
pz("Pagamento da taxa","até 08/02/2027","O pagamento da taxa deverá ser efetuado até o dia 08 de fevereiro de 2027."),
pz("Prova objetiva","21/03/2027","A prova objetiva será aplicada em 21 de março de 2027, no turno da manhã.")],
requisitos:[it("Ter ensino médio completo","São requisitos para investidura no cargo: ensino médio completo e Carteira Nacional de Habilitação categoria AB."),it("Ter CNH categoria AB","São requisitos para investidura no cargo: ensino médio completo e Carteira Nacional de Habilitação categoria AB.")],
documentos:[it("Documento de identidade, CPF, título de eleitor e comprovante de residência","No ato da posse, o candidato deverá apresentar documento de identidade, CPF, título de eleitor e comprovante de residência.")],
checklist:[ck("Fazer a inscrição pela internet","Inscreva-se entre 10/01/2027 e 05/02/2027.","As inscrições serão realizadas exclusivamente pela internet, no período de 10 de janeiro de 2027 a 05 de fevereiro de 2027."),ck("Pagar a taxa","Pague R$ 85,00 até 08/02/2027.","O pagamento da taxa deverá ser efetuado até o dia 08 de fevereiro de 2027.")],
alertas:["A inscrição é feita só pela internet."],lacunas:["Local de prova"]};
// PDF quebrado em linhas
export const B = `GOVERNO DO ESTADO DO MARANHÃO
SECRETARIA DE ESTADO DA SAÚDE
EDITAL Nº 03/2027 – PROCESSO SELETIVO
1. DAS DISPOSIÇÕES PRELIMINARES
1.1. O Processo Seletivo destina-se ao preenchimento de 120 (cento e vinte) vagas
para o cargo de Condutor de Ambulância, sendo 90 para ampla concorrência, 6 para
pessoas com deficiência e 24 para negros.
2. DAS INSCRIÇÕES
2.1. As inscrições estarão abertas das 10h do dia 15/01/2027 às 23h59 do dia
12/02/2027, no site do Instituto Avança.
2.2. A taxa de inscrição será de R$ 70,00, devendo o boleto ser pago até 15/02/2027.
3. DOS REQUISITOS
3.1. Escolaridade: ensino fundamental completo.
3.2. Carteira Nacional de Habilitação, categoria D, com curso de condutor de
veículos de emergência.
4. DA REMUNERAÇÃO
4.1. Vencimento-base de R$ 1.980,50 por 40 horas semanais.
5. DAS PROVAS
5.1. A Prova Objetiva será realizada na data provável de 14/03/2027.`;
export const bOut={encontrado:true,orgao:"Secretaria de Estado da Saúde do Maranhão",cargo:"Condutor de Ambulância",vagas:"120 vagas",remuneracao:"R$ 1.980,50",taxa_inscricao:"R$ 70,00",escolaridade:"Ensino fundamental completo",cnh:"Categoria D",
resumo_simples:"Processo seletivo para 120 vagas de Condutor de Ambulância no Maranhão.",
prazos:[pz("Inscrições","15/01/2027 a 12/02/2027","As inscrições estarão abertas das 10h do dia 15/01/2027 às 23h59 do dia 12/02/2027, no site do Instituto Avança."),
pz("Pagamento do boleto","15/02/2027","A taxa de inscrição será de R$ 70,00, devendo o boleto ser pago até 15/02/2027."),
pz("Prova objetiva (data provável)","14/03/2027","A Prova Objetiva será realizada na data provável de 14/03/2027.")],
requisitos:[it("Ensino fundamental completo","Escolaridade: ensino fundamental completo."),it("CNH categoria D com curso de condutor de veículos de emergência","Carteira Nacional de Habilitação, categoria D, com curso de condutor de veículos de emergência.")],
documentos:[],checklist:[ck("Inscrever-se","Faça a inscrição no site do Instituto Avança até 12/02/2027.","As inscrições estarão abertas das 10h do dia 15/01/2027 às 23h59 do dia 12/02/2027, no site do Instituto Avança.")],alertas:["A data da prova é provável e pode mudar."],lacunas:[]};
bOut.fontes_manchete = {
  orgao: "SECRETARIA DE ESTADO DA SAÚDE",
  cargo: "O Processo Seletivo destina-se ao preenchimento de 120 (cento e vinte) vagas para o cargo de Condutor de Ambulância, sendo 90 para ampla concorrência, 6 para pessoas com deficiência e 24 para negros.",
  vagas: "O Processo Seletivo destina-se ao preenchimento de 120 (cento e vinte) vagas para o cargo de Condutor de Ambulância, sendo 90 para ampla concorrência, 6 para pessoas com deficiência e 24 para negros.",
  remuneracao: "Vencimento-base de R$ 1.980,50 por 40 horas semanais.",
  taxa_inscricao: "A taxa de inscrição será de R$ 70,00, devendo o boleto ser pago até 15/02/2027.",
  escolaridade: "Escolaridade: ensino fundamental completo.",
  cnh: "Carteira Nacional de Habilitação, categoria D, com curso de condutor de veículos de emergência.",
};
export const C = `CÂMARA MUNICIPAL DE PALMEIRA
Concurso Público – Edital nº 2/2027
Cargo: Analista Legislativo I. Vagas: 4 + cadastro de reserva. Escolaridade: nível superior em Direito. Remuneração: R$ 6.450,00. Taxa de inscrição: R$ 120,00.
Período de inscrições: 20/01/2027 a 19/02/2027. Data da prova: 11/04/2027. Resultado final: 30/06/2027.
Não será exigida Carteira Nacional de Habilitação.
Documentos para a posse: RG, CPF, diploma e duas fotos 3x4.`;
export const cOut={encontrado:true,orgao:"Câmara Municipal de Palmeira",cargo:"Analista Legislativo I",vagas:"4 + cadastro de reserva",remuneracao:"R$ 6.450,00",taxa_inscricao:"R$ 120,00",escolaridade:"Nível superior em Direito",cnh:"Não exigida",
resumo_simples:"Concurso da Câmara Municipal de Palmeira para Analista Legislativo I, com 4 vagas e cadastro de reserva.",
prazos:[pz("Inscrições","20/01/2027 a 19/02/2027","Período de inscrições: 20/01/2027 a 19/02/2027."),pz("Prova","11/04/2027","Data da prova: 11/04/2027."),pz("Resultado final","30/06/2027","Resultado final: 30/06/2027.")],
requisitos:[it("Nível superior em Direito","Escolaridade: nível superior em Direito."),it("CNH não é exigida","Não será exigida Carteira Nacional de Habilitação.")],
documentos:[it("RG, CPF, diploma e duas fotos 3x4","Documentos para a posse: RG, CPF, diploma e duas fotos 3x4.")],checklist:[ck("Separar documentos","RG, CPF, diploma e duas fotos 3x4.","Documentos para a posse: RG, CPF, diploma e duas fotos 3x4.")],alertas:[],lacunas:[]};
cOut.fontes_manchete = {
  orgao: "CÂMARA MUNICIPAL DE PALMEIRA", cargo: "Cargo: Analista Legislativo I.", vagas: "Vagas: 4 + cadastro de reserva.",
  remuneracao: "Remuneração: R$ 6.450,00.", taxa_inscricao: "Taxa de inscrição: R$ 120,00.",
  escolaridade: "Escolaridade: nível superior em Direito.", cnh: "Não será exigida Carteira Nacional de Habilitação.",
};
