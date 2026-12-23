import { useEffect, useState, useRef } from "react";
import { authService } from "../api/auth";
import { convertDate } from "../utils/dates";
import { examsService } from "../api/exams";


function GenerateExam({exam_id}){

}





function AvailableTests({myExams}){
    const modalRef = useRef(null);

    const openModal = (name) => {
        name.current?.showModal();
    }

    const closeModal = (name) => {
        name.current?.close()
    }





    return ( <> 
    <div>
        <table className={"adminTable"}>
            <thead>
                <tr>
                    <th scope="col"> # </th>
                    <th scope="col"> Titre </th>
                    <th scope="col"> Disponible jusqu'au </th>
                    <th scope="col"> </th>
                </tr>
            </thead>
            <tbody>
                {myExams?.map((exam, i) => (
                    exam.is_open ? (
                        <tr key={exam.exam_id}>
                            <td>{i + 1}</td>
                            <td>{exam.title}</td>
                            <td>{convertDate(exam.closing_date)}</td>
                            <td> <button onClick={() => openModal(modalRef)}> Démarrer </button></td>
                        
                    </tr>) : (null)))}
            </tbody>
            
        </table>
    </div>
    <dialog id="startTest" className={"modalNewStudents"} ref={modalRef}> 
        Vous allez démarrer un test. Etes vous sûr? 
        <div>
            <button> Oui </button>
            <button onClick={() => closeModal(modalRef)}> Non </button>
        </div>
    </dialog>
    </>
)}







const UserConnected = () => {
    const [me, setMe] = useState(null);
    const [myClassroom, setMyClassroom] = useState(null);
    const [myTestsIDs, setMyTestsIDs] = useState(null);
    const [myExams, setMyExams] = useState(null)

    useEffect(() => {
        fetchMe()
    }, [])

    useEffect(() => {
        if(myTestsIDs){
            fetchExams(myTestsIDs?.tests)
        }
    }, [myTestsIDs])

    async function fetchMe() {
        const result = await authService.get_profile()
        setMe(result)
        setMyClassroom(result?.classroom)
        let classTests = {"tests": result?.affectations}
        let personalTests = {"tests": result?.classroom?.affectations.map((exam) => ({"exam_id": exam.exam_id}))}
        let uniqueExamsId = Object.assign({}, classTests, personalTests)
        setMyTestsIDs(uniqueExamsId)
        return true;
    }

    async function fetchExams(exam_ids) {
        try {
            const list_ids = exam_ids?.map((exam) => exam.exam_id) ?? [] ;
            const result = await examsService.getTest(list_ids);
            setMyExams(result?.data);
        } catch (err) {
            console.log("Error getting my tests: ", err)
        }
    }

    return (
        <>
        <section className="ProfSection">
            <h1>
                Bienvenue {me?.firstName}.
            </h1>
            <div>
                Ma classe: {myClassroom?.name}
            </div>
            <h1> Test disponibles </h1>
            <AvailableTests myExams={myExams}/>
            <h1>
                Mes soumissions
            </h1>

        </section>
        </>
    )
}

export default UserConnected;