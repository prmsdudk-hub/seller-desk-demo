export const beforeSend = (work)=>work.catch((e)=>{
        e.retryable = false;
        throw e;
    });
export class MarketError extends Error {
    constructor(message, { retryable = false, limit = false } = {}){
        super(message);
        this.retryable = retryable;
        this.limit = limit;
    }
}
