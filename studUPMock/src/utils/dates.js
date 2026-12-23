export function convertDate(date){
    const interDate = new Date(date)
    const formattedDate = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour:'2-digit',
        minute:'2-digit',
        hour12: false
    }).format(interDate).replace(',', ' ')
    return formattedDate
}