import express from 'express';
import chatRouter from '../routes/chat';
import conversationsRouter from '../routes/conversations';

const router = express.Router();

router.get('/healthCheck', (_req, res) => {
  res.send('Hello world!');
});

router.use('/conversations', conversationsRouter);
router.use(chatRouter);

export default router;
