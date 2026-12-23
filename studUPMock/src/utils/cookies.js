export function get_cookie(name){
    let cookieName = name + "=";
    let cookieArray = document.cookie.split("; ")
    console.log("getting cookie for ", cookieName, "in ", cookieArray)

    for (const i in cookieArray) {
        const element = cookieArray[i];
        if (element.startsWith(cookieName, 0)){
            return element.split("=")[1]
        }
    }
}