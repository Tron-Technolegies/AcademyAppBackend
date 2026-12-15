import * as dotenv from "dotenv";
dotenv.config();
import nodemailer from "nodemailer";

export const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: process.env.NODEMAILER_EMAIL, pass: process.env.NODEMAILER_PASS },
});

export const sendMail = async (transporter, mailOptions) => {
  try {
    await transporter.sendMail(mailOptions);
    console.log("mail has sent");
    return true;
  } catch (error) {
    console.log(error);
    return false;
  }
};
