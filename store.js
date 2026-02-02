const STORAGE_KEY = 'gestione-casa-transactions';

export const Store = {
    getTransactions() {
        const transactions = localStorage.getItem(STORAGE_KEY);
        return transactions ? JSON.parse(transactions) : [];
    },

    addTransaction(transaction) {
        const transactions = this.getTransactions();
        transactions.unshift(transaction); // Add to top
        localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
        return transactions;
    },

    deleteTransaction(id) {
        let transactions = this.getTransactions();
        transactions = transactions.filter(t => t.id !== id);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
        return transactions;
    },

    getTotals() {
        const transactions = this.getTransactions();
        return transactions.reduce((acc, t) => {
            acc.balance += t.type === 'income' ? t.amount : -t.amount;
            acc.income += t.type === 'income' ? t.amount : 0;
            acc.expense += t.type === 'expense' ? t.amount : 0;
            return acc;
        }, { balance: 0, income: 0, expense: 0 });
    }
};
