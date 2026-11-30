export declare class RegisterExpenseDto {
    branchId: string;
    category: string;
    costType: 'FIJO' | 'VARIABLE';
    thirdPartyTaxId: string;
    thirdPartyName: string;
    supplierInvoiceNum: string;
    sourceFund: 'BANCO' | 'CAJA_MENOR';
    amount: number;
    taxAmount?: number;
    supportFileUrl?: string;
    expenseDate: string;
}
export declare class PayAccountPayableDto {
    paymentAmount: number;
    applyEarlyPayDiscount?: boolean;
    paymentReference: string;
}
