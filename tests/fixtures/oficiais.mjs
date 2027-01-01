/*
  Trechos literais de dois editais públicos, como saem do PDF (pdftotext):
  calendário e quadro viram uma célula por linha. Lidos em 01/01/2027.
  GMI: Edital 001/2026, FSADU, https://1394.sousandrade.org.br/publicacoes
  PC-TO: Edital nº 1 – PCTO, Cebraspe, /concursos/pc_to_26_oficial
*/
export const GMI = `EDITAL DO CONCURSO PÚBLICO nº. 001 de 28/12/2026
A Prefeitura Municipal de Imperatriz – MA, por meio da Secretaria Municipal de Administração e Modernização – SEAMO,
no uso de suas atribuições legais e nos termos da Lei Municipal nº 1694, de 24 de novembro de 2017, no que couber,
torna pública, para conhecimento dos interessados, a realização do Concurso Público destinado ao preenchimento de
vagas oferecidas e formação de Cadastro Reserva para o cargo de Guarda Municipal, indicado no Anexo I, conforme as
normas e condições estabelecidas neste Edital.

1. O Concurso Público será regido por este Edital, seus anexos, avisos, atos complementares e eventuais retificações,
sendo sua execução de responsabilidade da Fundação Sousândrade de Apoio ao Desenvolvimento da UFMA – FSADU,
com supervisão da Comissão do Concurso Público instituída pela Portaria nº 273/2026 – GAB/SEAMO, de 16/12/2026.
4. CALENDÁRIO DE EVENTOS:
EVENTO

DATA / PERÍODO

Período de Inscrição (www.fsaduconcursos.org.br)

de 10h do dia 18/01/2027
às 17h do dia 08/03/2027

Período de pagamento do Valor de Inscrição

18/01/2027 a 09/03/2027

Período de solicitação de Isenção da Taxa de Inscrição

até 18 a 20/01/2027

Divulgação da Concorrência

até 01/04/2027

Prova Objetiva

04/04/2027

Divulgação do Gabarito Preliminar da Prova Objetiva

até 05/04/2027

Teste de Aptidão Física (TAF)

06, 07, 08 e 09/05/2027
conforme edital de convocação

Entrega de Exames Médicos

06, 07, 08 e 09/05/2027
conforme edital de convocação

ANEXO I
Demonstrativo dos Cargos, Requisitos, Jornada de Trabalho, Vencimento e Número de Vagas

NÍVEL MÉDIO

CÓD

CARGO

REQUISITOS

VENCIMENTO

JORNADA DE
TRABALHO

VAGAS
IMEDIATAS

CADASTRO
RESERVA

AMPLA

PcD

AMPLA

PcD

201

Guarda Municipal

Ensino Médio

R$ 2.833,21***

42h**

22

2

36

4`;
export const PCTO = `ESTADO DO TOCANTINS
SECRETARIA DA ADMINISTRAÇÃO DO ESTADO DO TOCANTINS (SECAD/TO)
SECRETARIA DA SEGURANÇA PÚBLICA DO ESTADO DO TOCANTINS (SSP/TO)
POLÍCIA CIVIL DO ESTADO DO TOCANTINS (PCTO)
CONCURSO PÚBLICO PARA O PROVIMENTO DE VAGAS NO CARGO DE OFICIAL INVESTIGADOR DE POLÍCIA
CIVIL
EDITAL Nº 1 – PCTO – OFICIAL INVESTIGADOR DE POLÍCIA CIVIL, DE 17 DE DEZEMBRO DE 2026
1 DAS DISPOSIÇÕES PRELIMINARES
1.1 O concurso público será regido por este edital e executado pelo Centro Brasileiro de Pesquisa em
Avaliação e Seleção e de Promoção de Eventos (Cebraspe) e pela SECAD/TO, SSP/TO e PC/TO.
REMUNERAÇÃO: R$ 7.917,97.
JORNADA DE TRABALHO: 40 horas semanais.
4 DAS VAGAS
4.1 As vagas estão distribuídas conforme o quadro a seguir:

Vagas
Vagas reservadas
Total de
ampla
para candidatos
vagas
concorrência
com deficiência
226
33
323`;

const pz = (rotulo, data, fonte_trecho) => ({ rotulo, data, fonte_trecho, pagina: null });
export const gmiOut = {
  encontrado: true, orgao: "Prefeitura Municipal de Imperatriz – MA", cargo: "Guarda Municipal", vagas: "30 vagas e 50 de cadastro reserva",
  remuneracao: "R$ 2.833,21", taxa_inscricao: null, escolaridade: "Ensino Médio", cnh: null, resumo_simples: "Concurso para Guarda Municipal.",
  fontes_manchete: { orgao: "A Prefeitura Municipal de Imperatriz – MA", cargo: "cargo de Guarda Municipal", vagas: "22 2 36 4", remuneracao: "R$ 2.833,21***", taxa_inscricao: null, escolaridade: "Ensino Médio", cnh: null },
  prazos: [pz("Prova Objetiva", "04/04/2027", "Prova Objetiva 04/04/2027"), pz("Pagamento do Valor de Inscrição", "18/01/2027 a 09/03/2027", "Período de pagamento do Valor de Inscrição 18/01/2027 a 09/03/2027")],
  requisitos: [], documentos: [], checklist: [], alertas: [], lacunas: [],
};
