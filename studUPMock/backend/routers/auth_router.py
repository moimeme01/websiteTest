from fastapi import APIRouter, Response, Request, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
import smtplib
from email.mime.text import MIMEText
from http import HTTPStatus
from dotenv import dotenv_values

from core.security import hash_password, verify_password, decode_token, create_access_token, create_refresh_token
from schemas.token import Token
from schemas.user import UserPublic, UserSchema, UserRegister
from models.user import User
from database import get_session

router = APIRouter(prefix="/auth", tags=["Authentication"])
env = dotenv_values("./.env")

is_production = env["ENVIRONMENT"] == "production"
print("Server running on production? ", is_production)

@router.post("/register", status_code=HTTPStatus.CREATED, response_model=UserPublic)
def register_user(user: UserRegister, session: Session = Depends(get_session)):
    print("arrived here")
    # Check if the user is already in the database or the email is already linked to an account
    dbuser = session.scalar(
        select(User).where(User.email == user.email)
    )

    print("arrived here")
    if dbuser is not None:
        if dbuser.email == user.email: 
            #The email already belongs to someone in the database.. 
            raise HTTPException(status_code=409, detail={
                "code": "EMAIL_ALREADY_IN_USE",
                "field": "email",
                "message": "Cette adresse email est déjà connectée a un compte. Si tu ne te souviens plus du mot de passe, tu peux en demaner un nouveau."
            })

    hashed_password = hash_password(user.password)

    #Otherwise we create it.
    dbuser = User(
        firstName=user.firstName,
        lastName=user.lastName,
        username=user.username,
        password=hashed_password,
        email=user.email,
        role=user.role,
        classroom_id=user.classroom_id,
        school=user.school,
        professor_id=user.professor_id
    )

    session.add(dbuser)
    session.commit()
    session.refresh(dbuser)

    message = f"""\
    A new user want to create an account on StudUP. Here's a recap:
    username = {user.username}
    email = {user.email},
    role = {user.role}.

    Check on your admin page to authorize it.
    """
    message = MIMEText(message, "plain")
    message["Subject"] = "New account request on studUP."
    message["From"] = env["EMAIL_SENDER"]

    with smtplib.SMTP_SSL("smtp.gmail.com", 465) as server:
        server.login(env["EMAIL_SENDER"], env["EMAIL_KEY"])
        server.sendmail(env["EMAIL_SENDER"], env["EMAIL_RECEIVER"], message.as_string())

    return dbuser

@router.post("/login", status_code=HTTPStatus.OK, response_model=Token)
def return_user(user: UserSchema, response: Response, session: Session = Depends(get_session)):

    dbuser = session.scalar(
        select(User).where(User.username == user.username)
    )
    if dbuser:
        print("user found.")

    if not dbuser: 
        print("There is no user")
        #Database don't have the user. 
        raise HTTPException(status_code=401, detail="It seems you don't have an account. Go to the Sign Up page.")

    if not verify_password(user.password, dbuser.password):
        raise HTTPException(status_code=401, detail="Wrong password")

    if not dbuser.authorized:
        raise HTTPException(status_code=403, detail="Your account is pending approval. Please wait for admin to authorize you.")

    access_token = create_access_token({
        "user_id": dbuser.id,
        "username": dbuser.username,
        "email": dbuser.email
    })

    refresh_token = create_refresh_token({
        "user_id": dbuser.id,
        "username": dbuser.username,
    })

    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=is_production,
        samesite="lax",
        max_age=7*24*60*60, #7 days
        path="/",
    )

    response.set_cookie(
        key="username",
        value=dbuser.username,
        httponly=False,
        secure=is_production,
        samesite="lax",
        max_age=7*24*60*60, #7 days
        path="/",
    )

    print(f"User {dbuser.username} logged in successfully.")
    return {"access_token": access_token, "role": dbuser.role, "authorized": dbuser.authorized}


@router.post("/refresh", response_model=Token)
def refresh_access_token(request: Request, response: Response, session: Session = Depends(get_session)):
    refresh_token = request.cookies.get("refresh_token")
    print("refresh token is ", refresh_token)

    if not refresh_token:
        print("No refresh token provided")
        raise HTTPException(status_code=401, detail="No refresh token provided")

    try:
        payload = decode_token(refresh_token)
        
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")

    if not payload or payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")

    # Verify user is still in DB or authorized
    user_id = payload["user_id"]

    if user_id is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid refresh token payload",
        )

    
    dbuser = session.scalar(select(User).where(User.id == user_id))
    if not dbuser:
        raise HTTPException(status_code=401, detail="User not found")

    if not dbuser.authorized:
        raise HTTPException(status_code=403, detail="Account not authorized")

    new_access = create_access_token({
        "user_id": dbuser.id,
        "username": dbuser.username,
        "email": dbuser.email
    })
    
    new_refresh = create_refresh_token({
        "user_id": dbuser.id,
        "username": dbuser.username,
    })

    response.set_cookie(
        key="refresh_token",
        value=new_refresh,
        httponly=True,
        secure=is_production,
        samesite="lax",
        max_age=7*24*60*60, #7 days
        path="/",
    )

    return {"access_token": new_access, "role": dbuser.role, "authorized": dbuser.authorized}

@router.post("/logout")
def logout_user(response: Response):
    response.delete_cookie(
        key="refresh_token",
        httponly=True,
        secure=is_production,
        samesite="lax",
        path="/",
    )
    return {"message": "Logged out successfully!"}
