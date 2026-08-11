/**
 * Helper Utilities & Stock Math Calculations
 * @module Utils
 */

export const StockUtils = {
    /**
     * Extrai valor numérico e texto de uma célula
     */
    parseMetricCellValue(cell) {
        if (cell === undefined || cell === null || String(cell).trim() === '') {
            return { num: null, texto: '-' };
        }

        if (typeof cell === 'number') {
            return isNaN(cell) ? { num: null, texto: '-' } : { num: cell, texto: `${cell}` };
        }

        const str = String(cell).trim();
        if (!str) return { num: null, texto: '-' };

        const match = str.match(/(-?\d+(?:[\.,]\d+)?)/);
        if (!match) return { num: null, texto: str };

        const num = parseFloat(match[1].replace(',', '.'));
        return {
            num: isNaN(num) ? null : num,
            texto: str
        };
    },

    /**
     * Extrai a unidade textual do campo (ex: "-770.6 - CX" -> "CX")
     */
    extrairUnidade(texto) {
        if (!texto || texto === '-') return 'UN';
        const partes = texto.split('-');
        if (partes.length > 1) {
            const possivelUnid = partes[partes.length - 1].trim();
            if (possivelUnid && isNaN(possivelUnid)) return possivelUnid.toUpperCase();
        }
        const palavras = texto.trim().split(/\s+/);
        const ultimaPalavra = palavras[palavras.length - 1].toUpperCase();
        if (ultimaPalavra && isNaN(ultimaPalavra)) return ultimaPalavra;
        return 'UN';
    },
/**
 * Aplica a regra de cálculo da Quantidade Sugerida:
 * 1. Procura o estoque NEGATIVO com prioridade: Coluna O (U3) -> Coluna N (U2) -> Coluna M (U1)
 * 2. Fórmula: |Estoque Disponível Negativo| + (30% do Estoque Mínimo)
 * 3. Se nenhum estoque estiver negativo, a quantidade sugerida é 0.
 */
calcularSugestaoEUnidade(valDisp1, valDisp2, valDisp3, valMin1, valMin2, valMin3) {
    let dispObj = null;
    let minObj = null;

    // Prioridade 1: Verifica Coluna O (Unidade 3) se estiver negativa
    if (valDisp3 && valDisp3.num !== null && valDisp3.num < 0) {
        dispObj = valDisp3;
        minObj = valMin3;
    } 
    // Prioridade 2: Verifica Coluna N (Unidade 2) se estiver negativa
    else if (valDisp2 && valDisp2.num !== null && valDisp2.num < 0) {
        dispObj = valDisp2;
        minObj = valMin2;
    } 
    // Prioridade 3: Verifica Coluna M (Unidade 1) se estiver negativa
    else if (valDisp1 && valDisp1.num !== null && valDisp1.num < 0) {
        dispObj = valDisp1;
        minObj = valMin1;
    }

    // Se nenhuma unidade estiver negativa (estoque positivo ou zerado), retorna 0
    if (!dispObj) {
        return { quantidadeSugerida: 0, unidade: 'UN', textoFormatado: '0' };
    }

    // Cálculo: Módulo do valor negativo + 30% do estoque mínimo cadastrado
    const estDisponivelNegativo = Math.abs(dispObj.num);
    const estMinimoNum = (minObj && minObj.num !== null) ? Math.abs(minObj.num) : 0;

    const qtdSugerida = estDisponivelNegativo + (0.30 * estMinimoNum);
    const unidade = this.extrairUnidade(dispObj.texto);

    return {
        quantidadeSugerida: qtdSugerida,
        unidade: unidade,
        textoFormatado: `${qtdSugerida.toFixed(1)} ${unidade}`
    };
},

    /**
     * Avalia criticidade baseada no estoque disponível
     */
    evaluateCriticality(disponivel) {
        if (disponivel !== null && disponivel < 0) {
            return { isCritico: true, motivo: "Estoque Negativo" };
        }
        return { isCritico: false, motivo: "Estável" };
    }
};