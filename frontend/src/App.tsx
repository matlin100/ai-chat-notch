import "./App.css";
import "./reset.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ConversationsList } from "./ConversationsList";
import { ChatPage } from "./ChatPage";

function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<ConversationsList />} />
                <Route path="/conversations/:id" element={<ChatPage />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;
