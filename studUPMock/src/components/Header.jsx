import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { get_cookie } from "../utils/cookies";


function Header () {
    const { user, isAuthenticated, logout } = useAuth();
    const  navigate  = useNavigate();
    const [ username, setUsername ] = useState("");
    const [ isStudentConnected, setIsStudentConnected] = useState(false)
    const [ isProfessorConnected, setIsProfessorConnected] = useState(false);
    const [ isAdminConnected, setIsAdminConnected] = useState(false);

    async function handleLogout() {
        navigate("/home", {replace: true});
        
        await logout(); 
    }

    useEffect(() => {
        try {
            if (isAuthenticated) { 
                console.log("is connected")
                if (user.role === "professor"){
                    setUsername(get_cookie("username"))
                    setIsProfessorConnected(true);
                } else if (user.role === "admin") {
                    setUsername("Maitre du jeu")
                    setIsAdminConnected(true);
                } else if (user.role === "student") {
                    console.log("username is ", get_cookie("username"))
                    setUsername(get_cookie("username"))
                    setIsStudentConnected(true);
                } else {
                    setIsAdminConnected(false);
                    setIsProfessorConnected(false);
                }
            } else {
                setIsAdminConnected(false);
                setIsProfessorConnected(false);
                setIsStudentConnected(false);
            }
        } catch (error) {
            setIsProfessorConnected(false);
            return error;
        }}, [isAuthenticated, user?.role] 
    );
    
    

    return (
        <> 
        <header className="header_style">
            <div className="logo">
                <Link className="logo_title" to="/home" hidden={isAuthenticated}> StudUP </Link>
                <Link className="logo_title" to="/admin" hidden={!isAdminConnected}> {username} </Link>
                <Link className="logo_title" to="/professor" hidden={!isProfessorConnected}> {username} </Link>
                <Link className="logo_title" to="/student" hidden={!isStudentConnected}> {username} </Link>
            </div>
            <div className="header_box_right">
                <Link className="header_link" hidden={isAuthenticated} to="/aide"> A propos </Link>
                <Link className="header_link" to="/comingsoon" hidden={!isProfessorConnected}> Rapport </Link>
                <Link className="header_link" hidden={!isProfessorConnected} to="/professor/mestests"> Mes Tests </Link>
                <Link className="header_link" hidden={!isProfessorConnected} to="/professor/mesclasses"> Mes Classes </Link>
                <Link className="header_link" to="/comingsoon" hidden={!isStudentConnected}> Mes Tests </Link>
                <Link className="header_link" to="/comingsoon" hidden={!isStudentConnected}> Mes Résultats </Link>
                <Link className="header_link" to="/comingsoon" hidden={!isStudentConnected}> Mes Ressources </Link>

                <Link className="header_link" to='/aide'> Aide </Link>
                <Link className="header_link" to="/register" hidden={isAuthenticated}> Nouvel utilisateur </Link>
                <Link className="header_link" to="/login" hidden={isAuthenticated}> Connexion </Link>
                <button className="header_button" onClick={handleLogout} hidden={!isAuthenticated}> Déconnexion </button>
            </div>
        </header>
        </>
    );
}

export default Header;